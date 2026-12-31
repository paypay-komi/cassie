// Launches the local gore detector (scripts/start-gore-detector.ps1) from the
// shard manager so it starts with the bot, is only spawned once, survives
// shard respawns, and auto-restarts if llama-server crashes.
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");
const gpuDevice = require("./gpuDevice");
const { releaseOllamaModels } = require("./ollamaKeepAlive");

const SCRIPT = path.join(
	__dirname,
	"..",
	"scripts",
	"start-gore-detector.ps1",
);

const RESTART_BASE_MS = 5000;
const RESTART_MAX_MS = 60000;
const RESTART_RESET_MS = 300000;
const MAX_RESTART_ATTEMPTS = 10;
const DEFAULT_PORT = 8080;

let child = null;
let stopping = false;
let restartTimer = null;
let healthyTimer = null;
let restartAttempts = 0;
let signalsBound = false;
let releasing = false;

function log(message) {
	process.stdout.write(`[GoreDetector] ${message}\n`);
}

function envFlagOff(name) {
	const value = String(process.env[name] ?? "")
		.trim()
		.toLowerCase();
	return ["off", "0", "false", "disabled", "none"].includes(value);
}

function enabled() {
	if (process.platform !== "win32") return false;
	if (envFlagOff("GORE_DETECTOR_AUTOSTART")) return false;
	if (envFlagOff("GORE_DETECTOR")) return false;
	return true;
}

function llamaDir() {
	return process.env.GORE_LLAMA_DIR || "L:\\AI\\llama.cpp";
}

function modelPath() {
	return (
		process.env.GORE_MODEL ||
		"L:\\AI\\models\\shieldgemma-2-4b-it\\shieldgemma-2-4b-it-Q4_K_M.gguf"
	);
}

function mmprojPath() {
	return (
		process.env.GORE_MMPROJ ||
		"L:\\AI\\models\\shieldgemma-2-4b-it\\mmproj-shieldgemma-2-4b-it-F16.gguf"
	);
}

function missingFiles() {
	const files = [
		[path.join(llamaDir(), "llama-server.exe"), "GORE_LLAMA_DIR"],
		[modelPath(), "GORE_MODEL"],
		[mmprojPath(), "GORE_MMPROJ"],
	];
	return files.filter(([file]) => !fs.existsSync(file));
}

function apiPort() {
	const explicit = Number.parseInt(process.env.GORE_DETECTOR_PORT, 10);
	if (Number.isFinite(explicit) && explicit > 0) return explicit;
	const url = String(process.env.GORE_DETECTOR_URL || "").trim();
	if (url) {
		try {
			const parsed = new URL(url);
			if (parsed.port) return Number(parsed.port);
			if (parsed.protocol === "https:") return 443;
			if (parsed.protocol === "http:") return 80;
		} catch {
			// fall through
		}
	}
	return DEFAULT_PORT;
}

function buildArgs() {
	const args = [
		"-NoProfile",
		"-ExecutionPolicy",
		"Bypass",
		"-File",
		SCRIPT,
	];
	const passthrough = [
		["GORE_LLAMA_DIR", "-LlamaDir"],
		["GORE_MODEL", "-Model"],
		["GORE_MMPROJ", "-Mmproj"],
		["GORE_DETECTOR_HOST", "-HostName"],
		["GORE_DETECTOR_PORT", "-Port"],
		["GORE_GPU_LAYERS", "-GpuLayers"],
		["GORE_CONTEXT", "-Context"],
	];
	for (const [envKey, flag] of passthrough) {
		const value = process.env[envKey];
		if (value) args.push(flag, value);
	}
	return args;
}

function restartDelay(attempt) {
	return Math.min(RESTART_MAX_MS, RESTART_BASE_MS * 2 ** attempt);
}

function portOpen(port, host = "127.0.0.1") {
	return new Promise((resolve) => {
		const socket = net.connect({ host, port });
		let settled = false;
		const done = (result) => {
			if (settled) return;
			settled = true;
			socket.destroy();
			resolve(result);
		};
		socket.setTimeout(1500);
		socket.once("connect", () => done(true));
		socket.once("timeout", () => done(false));
		socket.once("error", () => done(false));
	});
}

function bindSignals() {
	if (signalsBound) return;
	signalsBound = true;
	process.once("exit", stop);
	process.once("SIGINT", () => {
		stop();
		process.exit(0);
	});
	process.once("SIGTERM", () => {
		stop();
		process.exit(0);
	});
}

function scheduleRestart() {
	if (stopping || !enabled()) return;
	if (restartAttempts >= MAX_RESTART_ATTEMPTS) {
		log(`giving up after ${MAX_RESTART_ATTEMPTS} restart attempts`);
		return;
	}
	const delay = restartDelay(restartAttempts);
	restartAttempts += 1;
	log(
		`detector restarting in ${Math.round(delay / 1000)}s ` +
			`(attempt ${restartAttempts}/${MAX_RESTART_ATTEMPTS})`,
	);
	restartTimer = setTimeout(() => {
		restartTimer = null;
		launchDetector();
	}, delay);
	restartTimer.unref?.();
}

function spawnDetector() {
	if (stopping || child || !enabled()) return null;
	clearTimeout(restartTimer);
	restartTimer = null;

	const missing = missingFiles();
	if (missing.length) {
		log(
			`not started — missing: ${missing
				.map(([file, env]) => `${file} (${env})`)
				.join(", ")}`,
		);
		return null;
	}

	log("starting local gore detector (llama-server can take a while to load)");
	let proc;
	try {
		proc = spawn("powershell", buildArgs(), {
			cwd: process.cwd(),
			// CASSIE_GPU reaches the script through this inherited environment.
			env: process.env,
			windowsHide: true,
			stdio: ["ignore", "pipe", "pipe"],
		});
	} catch (error) {
		log(`failed to launch: ${error.message}`);
		scheduleRestart();
		return null;
	}

	child = proc;

	proc.stdout?.on("data", (data) => {
		process.stdout.write(`[GoreDetector] ${data}`);
	});
	proc.stderr?.on("data", (data) => {
		process.stderr.write(`[GoreDetector] ${data}`);
	});
	proc.on("error", (error) => {
		log(`process error: ${error.message}`);
	});
	proc.on("exit", (code, signal) => {
		child = null;
		clearTimeout(healthyTimer);
		healthyTimer = null;
		if (stopping) return;
		log(
			`detector exited (code ${code ?? "null"}, signal ${signal ?? "none"})`,
		);
		scheduleRestart();
	});

	clearTimeout(healthyTimer);
	healthyTimer = setTimeout(() => {
		healthyTimer = null;
		restartAttempts = 0;
	}, RESTART_RESET_MS);
	healthyTimer.unref?.();

	bindSignals();
	return proc;
}

// With a dedicated GPU, free any held Ollama model first so the detector gets
// its share of VRAM and Ollama later fits around it.
function launchDetector() {
	if (!gpuDevice.configuredGpu()) return spawnDetector();
	if (stopping || child || releasing || !enabled()) return null;
	if (missingFiles().length) return spawnDetector();
	releasing = true;
	releaseOllamaModels()
		.then((names) => {
			if (names.length) log(`unloaded ${names.join(", ")} from Ollama to make room`);
		})
		.finally(() => {
			releasing = false;
			spawnDetector();
		});
	return null;
}

function start() {
	if (stopping) return null;
	if (child) return child;
	if (!enabled()) {
		log("autostart disabled or unsupported platform; skipping");
		return null;
	}
	const port = apiPort();
	portOpen(port)
		.then((open) => {
			if (open) {
				log(`detector already listening on ${port}; not starting another`);
				if (gpuDevice.configuredGpu()) {
					log(
						`${gpuDevice.SETTING} applies only to detectors Cassie starts; ` +
							"stop the running one and restart Cassie to move it",
					);
				}
				return;
			}
			launchDetector();
		})
		.catch(() => launchDetector());
	return null;
}

function stop() {
	if (stopping) return;
	stopping = true;
	clearTimeout(restartTimer);
	clearTimeout(healthyTimer);
	restartTimer = null;
	healthyTimer = null;
	if (!child) return;
	try {
		if (process.platform === "win32") {
			spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
				stdio: "ignore",
			});
		} else {
			child.kill("SIGTERM");
		}
	} catch {
		// best effort
	}
	child = null;
}

module.exports = {
	start,
	stop,
	isRunning: () => Boolean(child),
	restartDelay,
	apiPort,
	enabled,
	// True when this host is set up to run the detector.
	expected: () => enabled() && missingFiles().length === 0,
	MAX_RESTART_ATTEMPTS,
};
