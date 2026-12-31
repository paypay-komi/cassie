// Decides how long Ollama keeps Cassie's models loaded. See docs/gpu.md.
const os = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { configuredGpu, resolveGpu } = require("./gpuDevice");

const run = promisify(execFile);
const GiB = 1024 ** 3;

// With a dedicated GPU, hold the latest model until Ollama needs the room for
// another one. Ollama evicts an idle model when the next one does not fit.
const DEDICATED_GPU_KEEP_ALIVE = -1;
// Largest part of a held model allowed to sit in system RAM.
const DEFAULT_SPILL_LIMIT_GIB = 6;
// System RAM that must stay free while a model spills into it.
const RAM_HEADROOM = 4 * GiB;
const VRAM_RESERVE = 0.5 * GiB;
// Runtime size relative to the model file, covering cache and compute buffers.
const RUNTIME_OVERHEAD = 1.35;
const PROBE_TIMEOUT_MS = 1500;
const DETECTOR_WAIT_MS = 60_000;

/**
 * Normalize Ollama keep_alive.
 * Env often has OLLAMA_KEEP_ALIVE=-1 (forever). Ollama accepts numeric -1, but
 * the string "-1" errors with `missing unit in duration`. Duration strings
 * like "10m" / "0s" are fine as strings.
 * @param {string|number|undefined|null} raw
 * @param {string|number} fallback
 */
function normalizeKeepAlive(raw, fallback = "0s") {
	if (raw === undefined || raw === null || raw === "") return fallback;
	if (typeof raw === "number" && Number.isFinite(raw)) return raw;
	const s = String(raw).trim();
	if (s === "-1") return -1;
	if (/^\d+$/.test(s)) return Number(s);
	if (/^-?\d+(\.\d+)?(ns|us|µs|ms|s|m|h)$/i.test(s)) return s;
	return fallback;
}

/**
 * keep_alive for a Cassie Ollama request before the memory check.
 * Without CASSIE_GPU this returns `fallback`. With CASSIE_GPU it ignores
 * OLLAMA_KEEP_ALIVE, which is often left at 0s from sharing a gaming GPU.
 * @param {string|number} [fallback]
 */
function ollamaKeepAlive(fallback = "0s", env = process.env) {
	if (!configuredGpu(env)) return fallback;
	return normalizeKeepAlive(env.CASSIE_GPU_KEEP_ALIVE, DEDICATED_GPU_KEEP_ALIVE);
}

function isImmediate(keepAlive) {
	return keepAlive === 0 || /^0+(\.0+)?[a-zµ]+$/i.test(String(keepAlive));
}

function spillLimit(env = process.env) {
	const value = Number.parseFloat(env.CASSIE_GPU_RAM_SPILL_GB);
	return (Number.isFinite(value) && value >= 0 ? value : DEFAULT_SPILL_LIMIT_GIB) * GiB;
}

function ollamaBaseUrl(url = process.env.OLLAMA_URL) {
	try {
		return new URL(url || "http://127.0.0.1:11434").origin;
	} catch {
		return "http://127.0.0.1:11434";
	}
}

function modelKey(name) {
	const key = String(name || "").toLowerCase();
	return key.includes(":") ? key : `${key}:latest`;
}

async function getModels(url, signal) {
	const response = await fetch(url, { signal });
	if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
	const { models } = await response.json();
	return Array.isArray(models) ? models : [];
}

// Unloads resident Ollama models so another workload can claim VRAM first.
// Best effort: resolves to the names it asked Ollama to unload.
async function releaseOllamaModels({ base = ollamaBaseUrl(), timeoutMs = 5000 } = {}) {
	const signal = AbortSignal.timeout(timeoutMs);
	try {
		const models = await getModels(`${base}/api/ps`, signal);
		const names = models.map((model) => model.model || model.name).filter(Boolean);
		await Promise.all(
			names.map((model) =>
				fetch(`${base}/api/generate`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ model, keep_alive: 0 }),
					signal,
				}).then((res) => res.arrayBuffer()),
			),
		);
		return names;
	} catch {
		return [];
	}
}

// Free VRAM on the chosen NVIDIA card, or null when it cannot be read.
async function freeVram(wanted = configuredGpu()) {
	try {
		const { stdout } = await run(
			"nvidia-smi",
			["--query-gpu=index,name,memory.free", "--format=csv,noheader,nounits"],
			{ timeout: PROBE_TIMEOUT_MS, windowsHide: true },
		);
		const cards = stdout
			.split(/\r?\n/)
			.map((line) => line.split(",").map((part) => part.trim()))
			.filter((parts) => parts.length === 3)
			.map(([index, name, free]) => ({
				id: `GPU${index}`,
				name,
				backend: "gpu",
				free: Number(free) * 1024 ** 2,
			}));
		const { device } = resolveGpu(wanted, cards);
		return device && Number.isFinite(device.free) ? device.free : null;
	} catch {
		return null;
	}
}

const fileSizes = new Map();
async function modelFileSize(base, model) {
	const key = `${base} ${modelKey(model)}`;
	if (fileSizes.has(key)) return fileSizes.get(key);
	const models = await getModels(`${base}/api/tags`, AbortSignal.timeout(PROBE_TIMEOUT_MS));
	const found = models.find((entry) => modelKey(entry.model || entry.name) === modelKey(model));
	if (!found?.size) return null;
	fileSizes.set(key, found.size);
	return found.size;
}

/**
 * Whether a model may stay loaded given how much of it sits in system RAM.
 * @param {{spill: number, freeRam: number, loaded: boolean, limit: number}} state
 */
function spillDecision({ spill, freeRam, loaded, limit }) {
	if (spill <= 0) return { hold: true };
	if (spill > limit) {
		return { hold: false, reason: `${gib(spill)} would sit in system RAM (limit ${gib(limit)})` };
	}
	const remaining = loaded ? freeRam : freeRam - spill;
	if (remaining < RAM_HEADROOM) {
		return { hold: false, reason: `only ${gib(Math.max(0, remaining))} of system RAM would stay free` };
	}
	return { hold: true };
}

function gib(bytes) {
	return `${(bytes / GiB).toFixed(1)} GiB`;
}

// Lets the gore detector claim its VRAM before an Ollama model loads.
let detectorReady = null;
async function waitForGoreDetector() {
	const detector = require("./goreDetectorService");
	if (!detector.expected()) return;
	const url = `http://127.0.0.1:${detector.apiPort()}/health`;
	const deadline = Date.now() + DETECTOR_WAIT_MS;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
			await response.arrayBuffer();
			if (response.ok) return;
		} catch {
			// Not listening yet.
		}
		await new Promise((resolve) => setTimeout(resolve, 2000));
	}
}

async function waitForResidency(wait = waitForGoreDetector) {
	if (!configuredGpu()) return;
	detectorReady ??= wait();
	await detectorReady;
}

const lastNotice = new Map();
function notice(model, reason) {
	if (lastNotice.get(model) === Boolean(reason)) return;
	lastNotice.set(model, Boolean(reason));
	if (reason) process.stdout.write(`[Ollama] not keeping ${model} loaded: ${reason}\n`);
}

/**
 * Final keep_alive for one request. With CASSIE_GPU set, a model is held only
 * while its spill into system RAM stays limited and RAM has headroom.
 */
async function residencyKeepAlive(url, model, fallback = "0s", deps = {}) {
	const keepAlive = ollamaKeepAlive(fallback);
	if (!configuredGpu() || isImmediate(keepAlive)) return keepAlive;

	await waitForResidency(deps.waitForDetector);

	const base = ollamaBaseUrl(url);
	try {
		const loaded = await getModels(`${base}/api/ps`, AbortSignal.timeout(PROBE_TIMEOUT_MS));
		const current = loaded.find((entry) => modelKey(entry.model || entry.name) === modelKey(model));
		let spill;
		if (current) {
			spill = Math.max(0, (current.size || 0) - (current.size_vram || 0));
		} else {
			const [fileSize, vram] = await Promise.all([
				modelFileSize(base, model),
				(deps.freeVram || freeVram)(),
			]);
			// Other loaded models are evicted to make room for this one.
			const reclaimable = loaded.reduce((sum, entry) => sum + (entry.size_vram || 0), 0);
			const size = (fileSize || 0) * RUNTIME_OVERHEAD;
			spill = vram === null ? size : Math.max(0, size - Math.max(0, vram + reclaimable - VRAM_RESERVE));
		}
		const decision = spillDecision({
			spill,
			freeRam: (deps.freeRam || os.freemem)(),
			loaded: Boolean(current),
			limit: spillLimit(),
		});
		notice(model, decision.reason || "");
		return decision.hold ? keepAlive : "0s";
	} catch {
		// The request itself reports an unreachable Ollama.
		return keepAlive;
	}
}

// Applies the residency policy to an Ollama request body.
async function withResidency(url, body) {
	if (!configuredGpu()) return body;
	return { ...body, keep_alive: await residencyKeepAlive(url, body.model, body.keep_alive) };
}

module.exports = {
	DEDICATED_GPU_KEEP_ALIVE,
	normalizeKeepAlive,
	ollamaKeepAlive,
	residencyKeepAlive,
	withResidency,
	waitForResidency,
	spillDecision,
	releaseOllamaModels,
};
