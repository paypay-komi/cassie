// AI-assisted: optionally launches the local gore-detector (llama.cpp server)
// when the bot starts, if it is not already running. Opt-in via
// GORE_DETECTOR_AUTOSTART=true. Paths come from GORE_LLAMA_DIR / GORE_MODEL /
// GORE_MMPROJ (see scripts/start-gore-detector.ps1).
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const axios = require("axios");
const { getLogger } = require("../../lib/logger");

const STARTUP_DELAY_MS = 15 * 1000;

function detectorUrl() {
	return String(process.env.GORE_DETECTOR_URL || "http://127.0.0.1:8080").replace(
		/\/+$/,
		"",
	);
}

function paths() {
	return {
		dir: process.env.GORE_LLAMA_DIR || "L:\\AI\\llama.cpp",
		model:
			process.env.GORE_MODEL ||
			"L:\\AI\\models\\shieldgemma-2-4b-it\\shieldgemma-2-4b-it-Q4_K_M.gguf",
		mmproj:
			process.env.GORE_MMPROJ ||
			"L:\\AI\\models\\shieldgemma-2-4b-it\\mmproj-shieldgemma-2-4b-it-F16.gguf",
	};
}

async function isUp() {
	try {
		await axios.get(`${detectorUrl()}/health`, { timeout: 2000 });
		return true;
	} catch (err) {
		// A 503 from llama-server still means it is running.
		return err?.response?.status === 503;
	}
}

module.exports = {
	name: "startGoreDetector",
	description: "Starts the local gore-detector server on boot (opt-in)",
	shard0Only: true,
	reloadAble: true,
	timer: null,

	async execute() {
		const log = getLogger("GoreDetector");
		if (String(process.env.GORE_DETECTOR_AUTOSTART || "") !== "true") {
			return;
		}
		this.timer = setTimeout(async () => {
			try {
				if (await isUp()) {
					log.info("Gore detector already running");
					return;
				}
				const { dir, model, mmproj } = paths();
				const exe = path.join(dir, "llama-server.exe");
				const missing = [
					[exe, "GORE_LLAMA_DIR"],
					[model, "GORE_MODEL"],
					[mmproj, "GORE_MMPROJ"],
				].filter(([p]) => !fs.existsSync(p));
				if (missing.length) {
					log.warn(
						`Gore detector not started — missing: ${missing
							.map(([p, env]) => `${p} (${env})`)
							.join(", ")}`,
					);
					return;
				}
				const script = path.join(
					process.cwd(),
					"scripts",
					"start-gore-detector.ps1",
				);
				const child = spawn(
					"powershell",
					["-ExecutionPolicy", "Bypass", "-File", script],
					{ detached: true, stdio: "ignore", windowsHide: true },
				);
				child.unref();
				log.info(`Gore detector starting (pid ${child.pid})`);
			} catch (err) {
				log.warn?.(`could not start gore detector: ${err.message}`);
			}
		}, STARTUP_DELAY_MS);
		this.timer.unref?.();
	},

	cleanup() {
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	},
};
