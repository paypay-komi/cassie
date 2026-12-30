"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const rateLimit = require("express-rate-limit");
const { getLogger } = require("../logger");
const { getPlayer } = require("./player");
const { activityEnabled, recentPlayError, isStarting } = require("./activity");
const video = require("./video");

const log = getLogger("MusicActivityWeb");

const PREFIX = "/music-activity";
const VIEW_DIR = path.join(__dirname, "..", "..", "views", "music-activity");
const ASSETS = new Set(["app.mjs", "app.css", "discord-sdk.min.mjs"]);
const TOKEN_TTL_MS = 6 * 60 * 60_000;
const INSTANCE_TTL_MS = 30_000;
const INSTANCE_ID = /^[A-Za-z0-9_-]{8,128}$/;
const SECRET = crypto.randomBytes(32);

function sign(payload) {
	return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}

function issueToken(guildId, now = Date.now()) {
	const payload = `${guildId}.${now + TOKEN_TTL_MS}`;
	return `${payload}.${sign(payload)}`;
}

function readToken(token, now = Date.now()) {
	const match = /^(\d{1,25})\.(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(String(token || ""));
	if (!match) return null;
	const expected = Buffer.from(sign(`${match[1]}.${match[2]}`));
	if (!crypto.timingSafeEqual(expected, Buffer.from(match[3]))) return null;
	return Number(match[2]) > now ? match[1] : null;
}

function clientIdOf(client) {
	return client?.application?.id || client?.user?.id || process.env.DISCORD_CLIENT_ID || "";
}

function trackView(track) {
	return { title: track.title, duration: track.duration ?? null };
}

function trackKey(player) {
	return `${player.sessionId}-${player.generation}`;
}

/** What the Activity page shows for one guild. */
function snapshot(guildId, token) {
	const player = getPlayer(guildId);
	const idle = () => {
		const error = recentPlayError(guildId);
		if (!error && isStarting(guildId)) return { state: "loading" };
		return { state: "idle", error };
	};
	if (!player) return idle();
	const track = player.queue.current;
	if (!track) return player.loading ? { state: "loading" } : idle();
	const session = video.watch(player);
	const media = `${PREFIX}/media/${token}`;
	let picture = { status: "loading" };
	if (!session) picture = { status: "error", reason: "Too many servers are watching video right now. Try again shortly." };
	else if (session.job) {
		const job = session.job.state();
		picture = { status: job.status, reason: job.reason, id: job.id, offset: job.offset };
		if (job.status === "ready") picture.url = `${media}/${job.id}/index.m3u8`;
	}
	return {
		// Wait for the first audio so the picture doesn't run ahead of it.
		state: player.paused ? "paused" : player.starting || !player.resource?.playbackDuration ? "loading" : "playing",
		track: {
			...trackView(track),
			key: trackKey(player),
			artwork: track.thumbnail ? `${media}/art/${trackKey(player)}.jpg` : null,
		},
		position: video.positionOf(player),
		speed: player.speed || 1,
		video: picture,
		loop: player.loop,
		next: player.queue.tracks.slice(0, 3).map(trackView),
		queued: player.queue.size,
	};
}

function createActivityRouter(client) {
	const router = express.Router();
	const instances = new Map();

	async function lookupInstance(id) {
		const cached = instances.get(id);
		if (cached && Date.now() - cached.at < INSTANCE_TTL_MS) return cached.value;
		const value = client.rest.get(`/applications/${clientIdOf(client)}/activity-instances/${id}`).catch((err) => {
			if (err?.status !== 404) log.warn("Activity instance lookup failed:", err?.message || err);
			return null;
		});
		instances.set(id, { at: Date.now(), value });
		while (instances.size > 500) instances.delete(instances.keys().next().value);
		const instance = await value;
		if (!instance) instances.delete(id);
		return instance;
	}

	const limiter = (max) => rateLimit({ windowMs: 60_000, max, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests" } });
	// Viewers arrive through Discord's proxy and may share an address.
	router.use(limiter(6000));

	router.get("/", (req, res) => sendPage(client, res));

	router.get("/assets/:file", (req, res) => {
		const file = req.params.file;
		if (file === "hls.min.js") {
			const dir = path.dirname(require.resolve("hls.js"));
			return res.type("application/javascript").sendFile(path.join(dir, "hls.light.min.js"));
		}
		if (!ASSETS.has(file)) return res.status(404).end();
		res.type(file.endsWith(".css") ? "text/css" : "application/javascript");
		res.sendFile(path.join(VIEW_DIR, file));
	});

	router.post("/session", limiter(120), async (req, res) => {
		res.set("Cache-Control", "no-store");
		if (!activityEnabled(client)) return res.status(503).json({ error: "The video Activity is turned off." });
		const id = req.body?.instanceId;
		if (typeof id !== "string" || !INSTANCE_ID.test(id)) return res.status(400).json({ error: "Open this from Discord." });
		const instance = await lookupInstance(id);
		if (!instance) return res.status(403).json({ error: "I couldn't confirm this Activity session. Try again, or reopen the Activity." });
		const guildId = instance.location?.guild_id;
		if (!guildId) return res.status(400).json({ error: "Music video only works in a server." });
		if (!client.guilds.cache.has(guildId)) return res.status(404).json({ error: "Video isn't available on this server." });
		res.json({ token: issueToken(guildId) });
	});

	router.get("/state/:token", (req, res) => {
		res.set("Cache-Control", "no-store");
		const token = req.params.token;
		const guildId = readToken(token);
		if (!guildId) return res.status(401).json({ error: "Session expired" });
		res.json(snapshot(guildId, token));
	});

	router.post("/retry/:token", limiter(60), (req, res) => {
		const guildId = readToken(req.params.token);
		if (!guildId) return res.status(401).json({ error: "Session expired" });
		video.retry(guildId);
		res.json({ ok: true });
	});

	router.get("/media/:token/art/:file", async (req, res) => {
		const guildId = readToken(req.params.token);
		if (!guildId) return res.status(401).end();
		const player = getPlayer(guildId);
		const track = player?.queue.current;
		if (!track?.thumbnail || req.params.file !== `${trackKey(player)}.jpg`) return res.status(404).end();
		const image = await video.loadArtwork(track.thumbnail);
		if (!image) return res.status(404).end();
		res.set("Cache-Control", "private, max-age=600").type("image/jpeg").send(image);
	});

	router.get("/media/:token/:job/:file", (req, res) => {
		const guildId = readToken(req.params.token);
		if (!guildId) return res.status(401).end();
		const file = video.findJob(guildId, req.params.job)?.file(req.params.file);
		if (!file) return res.status(404).end();
		const playlist = file.endsWith(".m3u8");
		res.type(playlist ? "application/vnd.apple.mpegurl" : "video/mp2t");
		res.set("Cache-Control", playlist ? "no-store" : "private, max-age=600");
		res.sendFile(file, { cacheControl: false }, (err) => {
			if (err && !res.headersSent) res.status(404).end();
		});
	});

	router.use((req, res) => res.status(404).json({ error: "Not found" }));
	return router;
}

function sendPage(client, res) {
	const html = fs.readFileSync(path.join(VIEW_DIR, "index.html"), "utf8").replace("{{clientId}}", clientIdOf(client).replace(/\D/g, ""));
	res.set("Cache-Control", "no-store").type("html").send(html);
}

/** Discord opens Activities at the site root with these query parameters. */
function isActivityLaunch(req) {
	return req.method === "GET" && req.path === "/" && typeof req.query.frame_id === "string" && typeof req.query.instance_id === "string";
}

function mountActivity(app, client) {
	app.use((req, res, next) => (isActivityLaunch(req) ? sendPage(client, res) : next()));
	app.use(PREFIX, createActivityRouter(client));
}

module.exports = { mountActivity, createActivityRouter, issueToken, readToken, snapshot, isActivityLaunch };
