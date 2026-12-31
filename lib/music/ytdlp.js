"use strict";

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { constants } = require("youtube-dl-exec");
const { resolveFfmpegPath } = require("./ffmpeg");

const LOOKUP_TIMEOUT_MS = 30_000;
// Flat playlist listing is cheap, but a huge list still needs a hard stop.
const PLAYLIST_TIMEOUT_MS = 45_000;
const PLAYLIST_SCAN_CAP = 300;

function binary() {
	return process.env.YTDLP_PATH || constants.YOUTUBE_DL_PATH;
}

function baseArgs() {
	// YouTube needs a JavaScript runtime; reuse the Node that runs Cassie.
	const args = ["--ignore-config", "--no-warnings", "--js-runtimes", `node:${process.execPath}`];
	if (process.env.YTDLP_COOKIES) args.push("--cookies", path.resolve(process.env.YTDLP_COOKIES));
	const ffmpeg = resolveFfmpegPath();
	if (ffmpeg && ffmpeg !== "ffmpeg") args.push("--ffmpeg-location", ffmpeg);
	return args;
}

function killTree(child) {
	if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
	if (process.platform !== "win32") {
		// The child leads its own process group; end any FFmpeg it started too.
		try {
			process.kill(-child.pid, "SIGKILL");
		} catch {
			/* already gone */
		}
		return;
	}
	// yt-dlp.exe runs as a child of its launcher, so end the whole tree.
	spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on("error", () => {});
}

function start(target, args, cwd) {
	return spawn(binary(), [...baseArgs(), ...args, "--", target], {
		cwd,
		stdio: ["ignore", "pipe", "pipe"],
		windowsHide: true,
		detached: process.platform !== "win32",
	});
}

/** Fetch metadata for a URL or a search such as ytsearch5:query. */
function lookup(target, { flat = false } = {}) {
	return new Promise((resolve, reject) => {
		const args = ["--dump-single-json", "--skip-download", "--no-playlist", "--playlist-end", flat ? "10" : "1"];
		if (flat) args.push("--flat-playlist");
		const child = start(target, args, os.tmpdir());
		const out = [];
		let err = "";
		const timer = setTimeout(() => {
			err += "\nTimed out";
			killTree(child);
		}, LOOKUP_TIMEOUT_MS);
		child.stdout.on("data", (chunk) => out.push(chunk));
		child.stderr.on("data", (chunk) => {
			if (err.length < 8000) err += chunk;
		});
		child.on("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			if (code !== 0) {
				const error = new Error(err.trim() || `yt-dlp exited with ${code}`);
				error.stderr = err;
				return reject(error);
			}
			try {
				resolve(JSON.parse(Buffer.concat(out).toString("utf8")));
			} catch (error) {
				reject(error);
			}
		});
	});
}

/**
 * List playlist entries without resolving each video.
 * `--dump-json` streams one object per line so a long playlist cannot
 * sit in memory as a single giant JSON blob, and `--playlist-end` plus
 * a timeout keep the play command from hanging.
 */
function listPlaylist(url, { limit = PLAYLIST_SCAN_CAP } = {}) {
	const cap = Math.max(1, Math.min(Number(limit) || PLAYLIST_SCAN_CAP, PLAYLIST_SCAN_CAP));
	return new Promise((resolve, reject) => {
		const args = [
			"--flat-playlist",
			"--dump-json",
			"--skip-download",
			"--yes-playlist",
			"--playlist-end",
			String(cap),
		];
		const child = start(url, args, os.tmpdir());
		const entries = [];
		let buf = "";
		let err = "";
		const timer = setTimeout(() => {
			err += "\nTimed out";
			killTree(child);
		}, PLAYLIST_TIMEOUT_MS);

		const takeLine = (line) => {
			const text = line.trim();
			if (!text || entries.length >= cap) return;
			try {
				entries.push(JSON.parse(text));
			} catch {
				/* skip a malformed line and keep the rest */
			}
		};

		child.stdout.on("data", (chunk) => {
			buf += chunk.toString("utf8");
			let nl;
			while ((nl = buf.indexOf("\n")) >= 0) {
				takeLine(buf.slice(0, nl));
				buf = buf.slice(nl + 1);
			}
		});
		child.stderr.on("data", (chunk) => {
			if (err.length < 8000) err += chunk;
		});
		child.on("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			if (buf.trim()) takeLine(buf);
			if (!entries.length) {
				const error = new Error(err.trim() || `yt-dlp exited with ${code}`);
				error.stderr = err;
				return reject(error);
			}
			const first = entries[0] || {};
			resolve({
				name: first.playlist_title || first.playlist || "YouTube playlist",
				count: Number(first.playlist_count || first.n_entries) || entries.length,
				entries,
			});
		});
	});
}

/** Stream audio from yt-dlp. Spawning directly keeps backpressure intact. */
function stream(url, format = "bestaudio/best") {
	// yt-dlp can leave fragment files behind, so give each stream its own folder.
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cassie-music-"));
	const child = start(url, ["--output", "-", "--format", format, "--quiet", "--no-playlist"], dir);
	child.stderr.resume();
	child.stdout.on("error", () => {});
	child.on("error", () => child.stdout.destroy());
	const cleanup = () => {
		try {
			fs.rmSync(dir, { recursive: true, force: true });
		} catch {
			/* best effort */
		}
	};
	child.cleanup = cleanup;
	child.on("exit", cleanup);
	child.on("error", cleanup);
	return child;
}

module.exports = { lookup, listPlaylist, stream, killTree, PLAYLIST_SCAN_CAP };
