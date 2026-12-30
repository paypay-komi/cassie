"use strict";

const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { getLogger } = require("../logger");
const { resolveFfmpegPath } = require("./ffmpeg");
const { isSoundcloudUrl, isHttpUrl } = require("./links");
const { trackInfo, fetchPublic } = require("./resolve");
const { openRelay } = require("./mediaRelay");
const ytdlp = require("./ytdlp");

const log = getLogger("MusicVideo");

// Each viewer pulls their own copy, so keep the picture small.
const MAX_HEIGHT = 480;
const FPS = 24;
const BITRATE_K = 500;
const MAXRATE_K = 650;
// One encode covers this much of a long track; the next stretch restarts it.
const WINDOW_SEC = 20 * 60;
const MAX_SESSIONS = 4;
const IDLE_MS = 30_000;
// Stop encoding once the video is this far ahead of the audio.
const AHEAD_SEC = 60;
const PROBE_TIMEOUT_MS = 20_000;
const AUDIO_ONLY_EXT = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac)$/i;
const IMAGE_CODECS = /^(mjpeg|png|bmp|gif|webp|images)$/i;
// Only plain media containers; this keeps FFmpeg from following playlists.
const FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mpegts,flv,avi,ogg,mpeg,asf,mp3,wav,flac,aac";

const sessions = new Map();
let sweeper = null;

function isVideoFormat(format) {
	if (!format?.url) return false;
	if (format.vcodec === "none") return false;
	if (format.ext === "mhtml" || /storyboard/i.test(format.format_note || "")) return false;
	// Bare manifest files are playlists, not media.
	if (format.ext === "mpd" || format.ext === "m3u8") return false;
	if (format.vcodec && IMAGE_CODECS.test(format.vcodec)) return false;
	if (!format.vcodec && AUDIO_ONLY_EXT.test(`.${format.ext}`)) return false;
	return true;
}

function isProgressive(format) {
	return /^(https?|http)$/.test(format.protocol || "") && isHttpUrl(format.url);
}

/** Pick a small video format from yt-dlp metadata, or null when there is none. */
function pickVideoFormat(info) {
	const formats = (info?.formats?.length ? info.formats : info ? [info] : []).filter(isVideoFormat);
	if (!formats.length) return null;
	const score = (f) => {
		const height = Number(f.height) || 360;
		let value = 0;
		// Prefer the tallest format up to the cap, and the smallest one above it.
		value += height <= MAX_HEIGHT ? height : -height;
		if (isProgressive(f)) value += 2000;
		if (/^(avc|h264)/i.test(f.vcodec || "")) value += 100;
		if (f.acodec === "none") value += 50;
		const bitrate = Number(f.vbr || f.tbr) || 0;
		if (bitrate > 1200) value -= 200;
		return value;
	};
	return formats.reduce((best, f) => (score(f) > score(best) ? f : best));
}

/** True when the track is known up front to have no picture. */
function audioOnly(track) {
	if (!track) return true;
	if (track.source === "soundcloud" || isSoundcloudUrl(track.webpageUrl)) return true;
	if (track.direct) {
		try {
			return AUDIO_ONLY_EXT.test(new URL(track.streamUrl).pathname);
		} catch {
			return true;
		}
	}
	return false;
}

function inputArgs(input) {
	return ["-hide_banner", "-nostdin", "-protocol_whitelist", "file,pipe,http,tcp", "-format_whitelist", FORMATS, "-i", input];
}

function runFfmpeg(args, cwd) {
	const bin = resolveFfmpegPath();
	if (!bin) throw new Error("FFmpeg is not available");
	return spawn(bin, args, { cwd, stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
}

/** Read the video stream description from FFmpeg's banner. */
function probe(input) {
	return new Promise((resolve) => {
		const child = runFfmpeg(inputArgs(input));
		child.stdin.end();
		let err = "";
		const timer = setTimeout(() => child.kill("SIGKILL"), PROBE_TIMEOUT_MS);
		child.stderr.on("data", (chunk) => {
			if (err.length < 20000) err += chunk;
		});
		child.on("error", () => {
			clearTimeout(timer);
			resolve(null);
		});
		child.on("close", () => {
			clearTimeout(timer);
			resolve(parseProbe(err));
		});
	});
}

function parseProbe(text) {
	if (!/Input #0/.test(text)) return null;
	const lines = text.split("\n").filter((line) => /Stream #0:\d+.*Video:/.test(line) && !/attached pic/.test(line));
	const line = lines.find((l) => !IMAGE_CODECS.test(/Video: (\w+)/.exec(l)?.[1] || ""));
	if (!line) return { video: false };
	const index = Number(/Stream #0:(\d+)/.exec(line)[1]);
	const codec = /Video: (\w+)/.exec(line)?.[1] || "";
	const size = /[ ,](\d{2,5})x(\d{2,5})[ ,[]/.exec(line);
	const fps = Number(/([\d.]+) fps/.exec(line)?.[1]) || 0;
	const kbps = Number(/(\d+) kb\/s/.exec(line)?.[1]) || 0;
	return { video: true, index, codec, width: Number(size?.[1]) || 0, height: Number(size?.[2]) || 0, fps, kbps };
}

function encodeArgs({ input, stream, offset, piped }) {
	const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file,pipe,http,tcp", "-format_whitelist", FORMATS];
	if (offset > 0 && !piped) args.push("-ss", offset.toFixed(2));
	args.push("-threads", "2", "-i", input);
	if (offset > 0 && piped) args.push("-ss", offset.toFixed(2));
	args.push("-t", String(WINDOW_SEC), "-map", `0:${stream.index}`, "-an", "-sn", "-dn");

	const copy = !piped && offset === 0 && stream.codec === "h264" && stream.height && stream.height <= MAX_HEIGHT && stream.kbps && stream.kbps <= MAXRATE_K;
	if (copy) {
		args.push("-c:v", "copy");
	} else {
		const fps = stream.fps && stream.fps < FPS ? Math.max(1, Math.round(stream.fps)) : FPS;
		args.push(
			"-vf", `scale=w='min(854,iw)':h='min(${MAX_HEIGHT},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=${fps}`,
			"-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main", "-pix_fmt", "yuv420p",
			"-b:v", `${BITRATE_K}k`, "-maxrate", `${MAXRATE_K}k`, "-bufsize", `${MAXRATE_K * 2}k`,
			"-g", String(fps * 2), "-keyint_min", String(fps * 2), "-sc_threshold", "0",
			"-threads", "2",
		);
	}
	args.push(
		"-f", "hls", "-hls_time", "2", "-hls_playlist_type", "event", "-hls_list_size", "0",
		"-hls_flags", "independent_segments+temp_file", "-hls_segment_filename", "seg%05d.ts", "index.m3u8",
	);
	return args;
}

class VideoJob {
	constructor(track, offset) {
		this.id = crypto.randomBytes(8).toString("hex");
		this.track = track;
		this.offset = offset;
		this.status = "loading";
		this.reason = null;
		this.done = false;
		this.closed = false;
		this.createdAt = Date.now();
		this.dir = null;
		this.cleanups = [];
	}

	fail(status, reason) {
		if (this.closed) return;
		this.failed = true;
		this.status = status;
		this.reason = reason;
		this.release();
	}

	release() {
		for (const cleanup of this.cleanups.splice(0)) {
			try {
				cleanup();
			} catch {
				/* best effort */
			}
		}
	}

	close() {
		this.closed = true;
		this.release();
		if (this.dir) {
			const dir = this.dir;
			this.dir = null;
			try {
				fs.rmSync(dir, { recursive: true, force: true });
			} catch {
				// Windows may hold the files briefly after FFmpeg exits.
				fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }, () => {});
			}
		}
	}

	async start() {
		try {
			await this.run();
		} catch (err) {
			log.warn(`Video for ${this.track.title} failed:`, err?.message || err);
			this.fail("error", "I couldn't load the video for this track.");
		}
	}

	async run() {
		const track = this.track;
		if (audioOnly(track)) return this.fail("none", "This track is audio only.");

		let url = track.streamUrl;
		let headers;
		let format = null;
		if (!track.direct) {
			const info = await trackInfo(track.webpageUrl);
			if (this.stopped) return;
			if (!info) throw new Error("No metadata");
			if (info.is_live) return this.fail("none", "Live streams don't have video here.");
			format = pickVideoFormat(info);
			if (!format) return this.fail("none", "This track is audio only.");
			url = format.url;
			headers = format.http_headers;
		}

		// YouTube refuses a stream until its available_at time.
		const wait = Number(format?.available_at) * 1000 - Date.now();
		if (wait > 0) {
			await new Promise((resolve) => setTimeout(resolve, Math.min(wait + 500, 15_000)));
			if (this.stopped) return;
		}

		this.dir = fs.mkdtempSync(path.join(os.tmpdir(), "cassie-video-"));
		let piped = Boolean(format && !isProgressive(format));
		let input = "pipe:0";
		let stream;
		if (!piped) {
			const relay = await openRelay(url, headers);
			if (this.stopped) return relay.close();
			stream = await probe(relay.url);
			if (this.stopped) return relay.close();
			if (stream) {
				this.cleanups.push(relay.close);
				this.relay = relay;
				input = relay.url;
				if (!stream.video) return this.fail("none", "This track is audio only.");
			} else {
				relay.close();
				if (!format) throw new Error("Could not read the video");
				// Let yt-dlp fetch the stream when a direct read is refused.
				piped = true;
			}
		}
		if (piped) stream = { index: "v:0", codec: format.vcodec || "", height: format.height || 0, fps: format.fps || 0, kbps: 0 };

		const dir = this.dir;
		const child = runFfmpeg(encodeArgs({ input, stream, offset: this.offset, piped }), dir);
		// Give the audio pipeline priority over video encoding.
		try {
			if (child.pid) os.setPriority(child.pid, 10);
		} catch {
			/* best effort */
		}
		this.cleanups.push(() => {
			if (child.exitCode !== null || child.signalCode !== null) return;
			// Remove anything FFmpeg wrote while it was shutting down.
			child.once("close", () => fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }, () => {}));
			child.kill("SIGKILL");
		});
		child.stdin.on("error", () => {});
		if (piped) {
			const source = ytdlp.stream(track.webpageUrl, String(format.format_id));
			this.cleanups.push(() => ytdlp.killTree(source));
			source.stdout.pipe(child.stdin);
		} else {
			child.stdin.end();
		}
		let err = "";
		child.stderr.on("data", (chunk) => {
			if (err.length < 4000) err += chunk;
		});
		child.on("error", (error) => {
			log.warn("FFmpeg failed to start:", error.message);
			this.fail("error", "I couldn't load the video for this track.");
		});
		child.on("close", (code) => {
			if (this.closed) return;
			this.done = true;
			this.release();
			if (!this.hasSegments()) {
				log.warn(`Video encode failed (${code}): ${err.trim()}`);
				this.fail("error", "I couldn't load the video for this track.");
			}
		});
	}

	get stopped() {
		return this.closed || this.failed;
	}

	hasSegments() {
		return Boolean(this.dir && fs.existsSync(path.join(this.dir, "index.m3u8")));
	}

	/** Seconds of video encoded so far. */
	encoded() {
		if (!this.hasSegments()) return 0;
		try {
			const text = fs.readFileSync(path.join(this.dir, "index.m3u8"), "utf8");
			let total = 0;
			for (const m of text.matchAll(/#EXTINF:([\d.]+)/g)) total += Number(m[1]);
			return total;
		} catch {
			return 0;
		}
	}

	/** Pause input while enough video is buffered ahead of `position`. */
	pace(position) {
		if (!this.relay || this.done) return;
		this.relay.hold(this.encoded() - (position - this.offset) > AHEAD_SEC);
	}

	state() {
		if (this.status === "loading" && this.hasSegments()) this.status = "ready";
		else if (this.status === "loading" && Date.now() - this.createdAt > 60_000) {
			this.fail("error", "The video took too long to load.");
		}
		return { id: this.id, status: this.status, reason: this.reason, offset: this.offset };
	}

	file(name) {
		if (!this.dir || !/^(index\.m3u8|seg\d{5,}\.ts)$/.test(name)) return null;
		return path.join(this.dir, name);
	}
}

function startOffset(position) {
	// Begin slightly before the audio so the first frame is ready in time.
	return position > 5 ? Math.floor(position - 2) : 0;
}

function positionOf(player) {
	if (typeof player.sourcePosition === "function") return player.sourcePosition();
	return player.starting ? 0 : (player.resource?.playbackDuration || 0) / 1000;
}

function ensureSweeper() {
	if (sweeper) return;
	sweeper = setInterval(() => {
		const now = Date.now();
		for (const [guildId, session] of sessions) {
			if (now - session.seen > IDLE_MS || session.player.destroyed) stopSession(guildId);
		}
		if (!sessions.size) {
			clearInterval(sweeper);
			sweeper = null;
		}
	}, 5_000);
	sweeper.unref();
}

function stopSession(guildId) {
	const session = sessions.get(guildId);
	if (!session) return;
	session.job?.close();
	session.next?.close();
	sessions.delete(guildId);
}

function atCapacity(except) {
	let busy = 0;
	for (const s of sessions.values()) {
		if (s !== except && s.job && (s.job.status === "loading" || s.job.status === "ready")) busy++;
	}
	return busy >= MAX_SESSIONS;
}

/** Keep a video encode running for this player's current track. */
function watch(player) {
	let session = sessions.get(player.guildId);
	if (session && session.player !== player) {
		stopSession(player.guildId);
		session = null;
	}
	if (!session) {
		if (atCapacity() && !audioOnly(player.queue.current)) return null;
		session = { player, job: null, next: null, seen: 0 };
		sessions.set(player.guildId, session);
		ensureSweeper();
	}
	session.seen = Date.now();

	const track = player.queue.current;
	if (!track || track.pending) {
		session.job?.close();
		session.job = null;
		return session;
	}
	const position = positionOf(player);
	const job = session.job;
	const active = job && (job.status === "ready" || job.status === "loading");
	// Restart at the audio position when the encode no longer covers it.
	const behind = active && !job.done && Date.now() - job.createdAt > 20_000 && position - job.offset - job.encoded() > 15;
	const outside = active && (position < job.offset - 1 || position > job.offset + WINDOW_SEC - 2 || behind);
	if (!job || job.track !== track || outside) {
		job?.close();
		if (!audioOnly(track) && atCapacity(session)) {
			stopSession(player.guildId);
			return null;
		}
		if (session.next?.track === track && !outside && session.next.status !== "error") {
			session.job = session.next;
		} else {
			session.next?.close();
			session.job = new VideoJob(track, startOffset(position));
			session.job.start();
		}
		session.next = null;
	}

	// Prepare the next song once this one is well ahead of the audio.
	const upcoming = player.loop === "track" ? null : player.queue.tracks[0];
	if (session.next && session.next.track !== upcoming) {
		session.next.close();
		session.next = null;
	}
	const current = session.job;
	current.pace(position);
	const settled = current.done || current.status === "none" || current.status === "error" ||
		(upcoming && !session.next && current.encoded() - (position - current.offset) > 30);
	if (settled && upcoming && !upcoming.pending && !session.next && !audioOnly(upcoming)) {
		session.next = new VideoJob(upcoming, 0);
		session.next.start();
	}
	session.next?.pace(0);
	return session;
}

/** Drop a failed encode so the next poll starts a fresh one. */
function retry(guildId) {
	const session = sessions.get(guildId);
	if (session?.job?.status !== "error") return;
	session.job.close();
	session.job = null;
}

function findJob(guildId, id) {
	const session = sessions.get(guildId);
	if (!session) return null;
	session.seen = Date.now();
	return [session.job, session.next].find((job) => job?.id === id) || null;
}

// Artwork for tracks without video, resized once and cached.
const artwork = new Map();

async function loadArtwork(url) {
	if (!isHttpUrl(url)) return null;
	if (artwork.has(url)) return artwork.get(url);
	const pending = (async () => {
		const response = await fetchPublic(url);
		if (!response.ok || !response.body) {
			response.body?.cancel().catch(() => {});
			return null;
		}
		const chunks = [];
		let size = 0;
		for await (const chunk of response.body) {
			size += chunk.length;
			if (size > 5 * 1024 * 1024) return null;
			chunks.push(chunk);
		}
		const sharp = require("sharp");
		return sharp(Buffer.concat(chunks), { limitInputPixels: 40_000_000 })
			.resize(640, 640, { fit: "inside", withoutEnlargement: true })
			.jpeg({ quality: 75 })
			.toBuffer();
	})().catch(() => null);
	artwork.set(url, pending);
	while (artwork.size > 30) artwork.delete(artwork.keys().next().value);
	return pending;
}

module.exports = {
	watch,
	retry,
	findJob,
	stopSession,
	positionOf,
	pickVideoFormat,
	parseProbe,
	audioOnly,
	encodeArgs,
	loadArtwork,
	sessions,
	MAX_HEIGHT,
};
