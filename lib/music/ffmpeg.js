"use strict";

const { spawnSync } = require("child_process");
const fs = require("fs");

let cachedPath = null;

function canRun(bin) {
	if (!bin) return false;
	try {
		const result = spawnSync(bin, ["-version"], {
			stdio: "ignore",
			timeout: 5000,
		});
		return result.status === 0;
	} catch {
		return false;
	}
}

/**
 * Prefer a system ffmpeg (already used by GIF commands). Fall back to the
 * ffmpeg-static binary so hosts without ffmpeg on PATH can still play.
 */
function resolveFfmpegPath() {
	if (cachedPath) return cachedPath;

	if (process.env.FFMPEG_PATH && canRun(process.env.FFMPEG_PATH)) {
		cachedPath = process.env.FFMPEG_PATH;
		return cachedPath;
	}

	if (canRun("ffmpeg")) {
		cachedPath = "ffmpeg";
		return cachedPath;
	}

	try {
		const staticPath = require("ffmpeg-static");
		if (staticPath && fs.existsSync(staticPath) && canRun(staticPath)) {
			cachedPath = staticPath;
			return cachedPath;
		}
	} catch {
		// ffmpeg-static is optional when a system ffmpeg exists.
	}

	return null;
}

function ensureFfmpegEnv() {
	const bin = resolveFfmpegPath();
	if (bin && bin !== "ffmpeg") {
		process.env.FFMPEG_PATH = bin;
	}
	return bin;
}

module.exports = { resolveFfmpegPath, ensureFfmpegEnv };
