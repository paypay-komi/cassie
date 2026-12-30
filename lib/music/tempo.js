"use strict";

const { spawn } = require("child_process");
const { resolveFfmpegPath } = require("./ffmpeg");

const MIN_SPEED = 0.25;
const MAX_SPEED = 3;
const DEFAULT_SPEED = 1;

function validSpeed(speed) {
	return typeof speed === "number" && Number.isFinite(speed) && speed >= MIN_SPEED && speed <= MAX_SPEED;
}

/** FFmpeg atempo only accepts 0.5–2, so chain filters for wider speeds. */
function atempoChain(speed) {
	const parts = [];
	let rest = speed;
	while (rest > 2.0001) {
		parts.push("atempo=2.0");
		rest /= 2;
	}
	while (rest < 0.4999) {
		parts.push("atempo=0.5");
		rest /= 0.5;
	}
	if (Math.abs(rest - 1) > 0.0001) parts.push(`atempo=${Number(rest.toFixed(4))}`);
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
	return `${Number(Number(speed).toFixed(2))}x`;
}

module.exports = {
	MIN_SPEED,
	MAX_SPEED,
	DEFAULT_SPEED,
	validSpeed,
	atempoChain,
	needsFilter,
	filterAudio,
	formatSpeed,
};
