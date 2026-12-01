// Launches the local AI-image detector (scripts/start-ai-image-detector.ps1)
// alongside the bot so the "aiimage" automod filter has a detector without a
// separate terminal. Runs from the shard manager process so it survives shard
// respawns, is started only once, and auto-restarts if it crashes.
const path = require("node:path");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");

const SCRIPT = path.join(
	__dirname,
	"..",
	"scripts",
	"start-ai-image-detector.ps1",
);

const RESTART_BASE_MS = 5000;
const RESTART_MAX_MS = 60000;
const RESTART_RESET_MS = 300000;
const MAX_RESTART_ATTEMPTS = 10;

let child = null;
let stopping = false;
let restartTimer = null;
let healthyTimer = null;
let restartAttempts = 0;
let signalsBound = false;

function log(message) {
	process.stdout.write(`[AiImageDetector] ${message}\n`);
}

function enabled() {
	if (process.platform !== "win32") return false;
	const autostart = String(process.env.AI_IMAGE_AUTOSTART ?? "")
		.trim()
		.toLowerCase();
	if (["off", "0", "false", "disabled", "none"].includes(autostart)) {
		return false;
	}
	const detector = String(process.env.AI_IMAGE_DETECTOR ?? "")
		.trim()
		.toLowerCase();
	if (["off", "0", "false", "disabled", "none"].includes(detector)) {
		return false;
	}
	return true;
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
		["AI_IMAGE_LOCAL_MODEL", "-Model"],
		["AI_IMAGE_LLAMA_DIR", "-LlamaDir"],
		["AI_IMAGE_MODEL_DIR", "-ModelDir"],
		["AI_IMAGE_ENCODER_PORT", "-EncoderPort"],
		["AI_IMAGE_API_PORT", "-ApiPort"],
		["AI_IMAGE_GPU_LAYERS", "-GpuLayers"],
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

function apiPort() {
	const value = Number.parseInt(process.env.AI_IMAGE_API_PORT, 10);
	return Number.isFinite(value) && value > 0 ? value : 8091;
}

// True if something is already serving the detector API (e.g. started
// manually), so we don't spawn a duplicate stack.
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
		spawnDetector();
	}, delay);
	restartTimer.unref?.();
}

function spawnDetector() {
	if (stopping || child || !enabled()) return null;
	clearTimeout(restartTimer);
	restartTimer = null;

	log("starting local AI-image detector (this can take a minute on first run)");
	let proc;
	try {
		proc = spawn("powershell", buildArgs(), {
			cwd: process.cwd(),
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
		process.stdout.write(`[AiImageDetector] ${data}`);
	});
	proc.stderr?.on("data", (data) => {
		process.stderr.write(`[AiImageDetector] ${data}`);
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

	// A detector that stays up is considered healthy; reset the backoff.
	clearTimeout(healthyTimer);
	healthyTimer = setTimeout(() => {
		healthyTimer = null;
		restartAttempts = 0;
	}, RESTART_RESET_MS);
	healthyTimer.unref?.();

	bindSignals();
	return proc;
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
				return;
			}
			spawnDetector();
		})
		.catch(() => spawnDetector());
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
	MAX_RESTART_ATTEMPTS,
};
