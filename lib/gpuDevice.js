// Resolves the CASSIE_GPU setting (a card name such as "3060") to one device
// for the local GPU workloads Cassie launches. See docs/gpu.md.
const { spawnSync } = require("node:child_process");

const SETTING = "CASSIE_GPU";
const LIST_TIMEOUT_MS = 30000;

// Inherited llama.cpp placement options that could fight CASSIE_GPU or make
// `--list-devices` fail. They are cleared only when CASSIE_GPU is set.
const LLAMA_PLACEMENT_ENV = [
	"LLAMA_ARG_DEVICE",
	"MTMD_BACKEND_DEVICE",
	"LLAMA_ARG_MAIN_GPU",
	"LLAMA_ARG_SPLIT_MODE",
	"LLAMA_ARG_TENSOR_SPLIT",
	"LLAMA_ARG_MMPROJ_OFFLOAD",
	"LLAMA_ARG_NO_MMPROJ_OFFLOAD",
];

const BACKEND_PRIORITY = ["cuda", "rocm", "hip", "vulkan"];

function configuredGpu(env = process.env) {
	return String(env[SETTING] ?? "").trim();
}

function normalize(value) {
	return String(value).toLowerCase().replace(/\s+/g, " ").trim();
}

function backendOf(id) {
	return id.replace(/\d+$/, "").toLowerCase();
}

// Parses `llama-server --list-devices` output, whose lines look like
// "  CUDA0: NVIDIA GeForce RTX 5080 (16303 MiB, 15000 MiB free)".
function parseLlamaDevices(output) {
	const devices = [];
	let listing = false;
	for (const line of String(output).split(/\r?\n/)) {
		if (/^\s*Available devices:/.test(line)) {
			listing = true;
			continue;
		}
		if (!listing) continue;
		const match = /^\s+([A-Za-z][\w.-]*):\s+(.+?)\s+\(\d+ MiB, \d+ MiB free\)\s*$/.exec(line);
		if (!match) continue;
		const [, id, name] = match;
		const backend = backendOf(id);
		// BLAS and RPC entries are not local GPUs.
		if (backend === "blas" || backend === "rpc") continue;
		devices.push({ id, name, backend });
	}
	return devices;
}

function backendRank(backend) {
	const rank = BACKEND_PRIORITY.indexOf(backend);
	return rank === -1 ? BACKEND_PRIORITY.length : rank;
}

// Finds the one device that `wanted` names. Matches an exact device id
// ("CUDA1"), an exact card name, or part of a card name ("3060").
function resolveGpu(wanted, devices) {
	const query = normalize(wanted);
	if (!query) return { device: null, reason: "no GPU name given" };

	const byId = devices.find((device) => normalize(device.id) === query);
	if (byId) return { device: byId };

	let matches = devices.filter((device) => normalize(device.name) === query);
	if (!matches.length) {
		matches = devices.filter((device) => normalize(device.name).includes(query));
	}
	if (!matches.length) return { device: null, reason: "not found" };

	// One card can show up under several backends (CUDA and Vulkan). Use the
	// preferred backend and require a single match within it.
	const best = Math.min(...matches.map((device) => backendRank(device.backend)));
	const backend = matches.find((device) => backendRank(device.backend) === best).backend;
	const candidates = matches.filter((device) => device.backend === backend);
	if (candidates.length > 1) {
		return {
			device: null,
			reason: `ambiguous, matches ${candidates.map(describe).join(", ")}`,
		};
	}
	return { device: candidates[0] };
}

function describe(device) {
	return `${device.id} (${device.name})`;
}

function listLlamaDevices(server, env = process.env) {
	const probeEnv = { ...env };
	for (const key of LLAMA_PLACEMENT_ENV) delete probeEnv[key];
	const result = spawnSync(server, ["--list-devices"], {
		env: probeEnv,
		encoding: "utf8",
		timeout: LIST_TIMEOUT_MS,
		windowsHide: true,
	});
	if (result.error) throw result.error;
	const output = `${result.stdout || ""}\n${result.stderr || ""}`;
	if (result.status !== 0 || !output.includes("Available devices:")) {
		throw new Error(`--list-devices failed (exit code ${result.status})`);
	}
	return parseLlamaDevices(output);
}

function cpuPlan(wanted, reason, devices = []) {
	const seen = devices.length ? ` Available: ${devices.map(describe).join(", ")}.` : "";
	return {
		mode: "cpu",
		device: "none",
		message: `${SETTING}="${wanted}" ${reason}; falling back to CPU.${seen}`,
		// Older llama.cpp ignores MTMD_BACKEND_DEVICE=none, so also disable offload.
		args: ["--device", "none", "--no-mmproj-offload"],
		env: { LLAMA_ARG_DEVICE: "none", MTMD_BACKEND_DEVICE: "none" },
		unsetEnv: LLAMA_PLACEMENT_ENV,
		gpuLayers: 0,
	};
}

// Builds the llama.cpp flags and environment that pin both the model and its
// vision projector (mmproj) to the chosen GPU, or to the CPU if it is missing.
function planLlamaGpu(server, wanted, { list = listLlamaDevices } = {}) {
	let devices;
	try {
		devices = list(server);
	} catch (error) {
		return cpuPlan(wanted, `could not be resolved (${error.message})`);
	}
	const { device, reason } = resolveGpu(wanted, devices);
	if (!device) return cpuPlan(wanted, reason, devices);
	return {
		mode: "gpu",
		device: device.id,
		message:
			`${SETTING}="${wanted}" resolved to ${describe(device)}; ` +
			`model --device ${device.id}, mmproj MTMD_BACKEND_DEVICE=${device.id}`,
		args: ["--device", device.id],
		// MTMD_BACKEND_DEVICE selects the mmproj device on old and new llama.cpp.
		env: { LLAMA_ARG_DEVICE: device.id, MTMD_BACKEND_DEVICE: device.id },
		unsetEnv: LLAMA_PLACEMENT_ENV,
		gpuLayers: null,
	};
}

module.exports = {
	SETTING,
	configuredGpu,
	parseLlamaDevices,
	resolveGpu,
	listLlamaDevices,
	planLlamaGpu,
};

// CLI for PowerShell launchers: node lib/gpuDevice.js <llama-server>
if (require.main === module) {
	const [server] = process.argv.slice(2);
	process.stdout.write(`${JSON.stringify(planLlamaGpu(server, configuredGpu()))}\n`);
}
