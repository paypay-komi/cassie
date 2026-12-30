"use strict";

const { spawn } = require("child_process");
const { resolveFfmpegPath } = require("./ffmpeg");

const DEFAULT_SPEED = 1;

function validSpeed(speed) {
	return typeof speed === "number" && Number.isFinite(speed) && speed > 0;
}

/**
 * FFmpeg atempo accepts 0.5–100 on this host's filter, so chain filters
 * when the requested speed is outside that range.
 */
function atempoChain(speed) {
	const parts = [];
	let rest = speed;
	while (rest > 100.0001) {
		parts.push("atempo=100.0");
		rest /= 100;
	}
	while (rest < 0.4999) {
		parts.push("atempo=0.5");
		rest /= 0.5;
	}
	if (Math.abs(rest - 1) > 0.0001) parts.push(`atempo=${Number(rest.toPrecision(6))}`);
	return parts.join(",") || "anull";
}

function needsFilter({ speed = DEFAULT_SPEED, seek = 0 } = {}) {
	return seek > 0.05 || Math.abs(speed - DEFAULT_SPEED) > 0.0001;
}

/**
 * Decode a live audio pipe, optionally seek, and change tempo.
 * Output is WAV so the Discord player can still read it as arbitrary audio.
 */
function filterAudio(input, { speed = DEFAULT_SPEED, seek = 0 } = {}) {
	const bin = resolveFfmpegPath();
	if (!bin) {
		const err = new Error("Playback needs FFmpeg on this host.");
		err.detail = err.message;
		throw err;
	}

	const args = ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vn"];
	// Piped input is not seekable, so discard decoded audio instead of jumping.
	if (seek > 0.05) args.push("-ss", seek.toFixed(3));
	if (Math.abs(speed - DEFAULT_SPEED) > 0.0001) args.push("-filter:a", atempoChain(speed));
	args.push("-f", "wav", "pipe:1");

	const child = spawn(bin, args, {
		stdio: ["pipe", "pipe", "pipe"],
		windowsHide: true,
	});
	child.stderr.resume();
	input.pipe(child.stdin);
	child.stdin.on("error", () => {});
	input.on("error", () => {
		try {
			child.stdin.destroy();
		} catch {
			/* already gone */
		}
	});
	child.on("error", () => child.stdout.destroy());

	child.cleanup = () => {
		try {
			input.unpipe(child.stdin);
		} catch {
			/* already gone */
		}
		try {
			input.destroy();
		} catch {
			/* already gone */
		}
		try {
			if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
		} catch {
			/* already gone */
		}
	};
	return { input: child.stdout, process: child };
}

function formatSpeed(speed) {
	const n = Number(speed);
	if (!Number.isFinite(n)) return `${speed}x`;
	// Keep tiny speeds from rounding down to 0.
	const text = Math.abs(n) >= 0.01 ? String(Number(n.toFixed(2))) : String(n);
	return `${text}x`;
}

module.exports = {
	DEFAULT_SPEED,
	validSpeed,
	atempoChain,
	needsFilter,
	filterAudio,
	formatSpeed,
};
