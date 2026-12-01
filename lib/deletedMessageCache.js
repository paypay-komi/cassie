// AI-assisted: pre-cache for deleted/edited message logging.
//
// Discord cannot fetch a deleted message, and attachment CDN URLs expire. So
// for guilds/channels covered by an enabled log destination we snapshot message
// metadata in memory and stream attachment bytes to a temp directory while the
// message still exists. The engine later re-uploads from this cache.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { getLogger } = require("./logger");
const ml = require("./messageLog");

const log = getLogger("MsgCache");

const CACHE_DIR =
	process.env.MESSAGE_LOG_CACHE_DIR ||
	path.join(os.tmpdir(), "cassie-msgcache");
const CONFIG_TTL_MS = 30000;
const DEFAULT_TTL_DAYS = 30;
const DOWNLOAD_CONCURRENCY = 4;
const DOWNLOAD_TIMEOUT_MS = 60000;

const snapshots = new Map(); // messageId -> snapshot
const guildCache = new Map(); // guildId -> { at, config, destinations }

let activeDownloads = 0;
const downloadQueue = [];

function safeName(name, fallback) {
	return (
		String(name || fallback || "file")
			.replace(/[^\w.\-]+/g, "_")
			.slice(0, 100) || "file"
	);
}

async function loadGuild(client, guildId) {
	const cached = guildCache.get(guildId);
	const now = Date.now();
	if (cached && now - cached.at < CONFIG_TTL_MS) return cached;
	let config = null;
	let destinations = [];
	try {
		const prisma = client.db.prisma;
		const [cfg, dests] = await Promise.all([
			prisma.guildLogConfig.findUnique({ where: { guildId } }),
			prisma.guildLogDestination.findMany({
				where: { guildId },
				orderBy: { position: "asc" },
			}),
		]);
		config = cfg;
		destinations = dests;
	} catch (err) {
		log.warn(`Failed to load log config for ${guildId}: ${err.message}`);
	}
	const entry = { at: now, config, destinations };
	guildCache.set(guildId, entry);
	return entry;
}

function invalidateGuild(guildId) {
	if (guildId) guildCache.delete(guildId);
	else guildCache.clear();
}

// Determine whether a channel is covered by any enabled destination, and
// whether any covering destination wants attachment bytes.
async function coverageFor(client, guildId, channelId, categoryId) {
	const { config, destinations } = await loadGuild(client, guildId);
	if (!config?.enabled) return { covered: false, needsMedia: false };
	let covered = false;
	let needsMedia = false;
	for (const destination of destinations) {
		if (!destination.enabled || !destination.channelId) continue;
		if (!ml.channelCoveredByScopes(destination.scopes, channelId, categoryId)) {
			continue;
		}
		covered = true;
		if (destination.includeAttachments) needsMedia = true;
	}
	return { covered, needsMedia };
}

function snapshotFromMessage(message) {
	const attachments = [...(message.attachments?.values?.() || [])].map((a) => ({
		name: a.name,
		contentType: a.contentType || null,
		size: a.size || 0,
		spoiler: Boolean(a.spoiler) || String(a.name || "").startsWith("SPOILER_"),
		url: a.url,
		filePath: null,
		cached: false,
		failed: false,
	}));
	const embeds = [...(message.embeds?.values?.() || [])].map((e) => {
		const data = typeof e.toJSON === "function" ? e.toJSON() : e.data || {};
		return {
			title: data.title || null,
			description: data.description || null,
			url: data.url || null,
			image: data.image?.url || null,
			thumbnail: data.thumbnail?.url || null,
			video: data.video?.url || null,
			color: data.color ?? null,
		};
	});
	const stickers = [...(message.stickers?.values?.() || [])].map((s) => ({
		name: s.name,
		url: s.url || null,
	}));
	return {
		id: message.id,
		guildId: message.guild?.id || null,
		channelId: message.channelId,
		categoryId: message.channel?.parentId || null,
		authorId: message.author?.id || null,
		authorTag: message.author?.tag || message.author?.username || "unknown",
		authorAvatarUrl:
			(typeof message.author?.displayAvatarURL === "function"
				? message.author.displayAvatarURL({ size: 128 })
				: null) || null,
		authorBot: Boolean(message.author?.bot),
		authorWebhook: Boolean(message.webhookId),
		authorRoleIds: message.member
			? [...message.member.roles.cache.keys()]
			: [],
		content: message.content || "",
		createdAt: message.createdTimestamp || Date.now(),
		attachments,
		embeds,
		stickers,
		fromCache: true,
		cachedAt: Date.now(),
	};
}

function runQueue() {
	while (activeDownloads < DOWNLOAD_CONCURRENCY && downloadQueue.length) {
		const job = downloadQueue.shift();
		activeDownloads += 1;
		job()
			.catch(() => {})
			.finally(() => {
				activeDownloads -= 1;
				runQueue();
			});
	}
}

async function downloadAttachment(snapshot, attachment, index) {
	try {
		const dir = path.join(CACHE_DIR, snapshot.guildId, snapshot.id);
		await fsp.mkdir(dir, { recursive: true });
		const filePath = path.join(
			dir,
			`${index}__${safeName(attachment.name, `att${index}`)}`,
		);
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
		try {
			const res = await fetch(attachment.url, {
				signal: controller.signal,
				headers: { "User-Agent": "CassieBot (message-log cache)" },
			});
			if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
			await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(filePath));
		} finally {
			clearTimeout(timer);
		}
		attachment.filePath = filePath;
		attachment.cached = true;
	} catch (err) {
		attachment.failed = true;
		log.warn(`Cache download failed (${snapshot.id}/${index}): ${err.message}`);
	}
}

async function cacheMessage(client, message) {
	if (!message?.guild) return;
	const guildId = message.guild.id;
	const channelId = message.channelId;
	const categoryId = message.channel?.parentId || null;
	const coverage = await coverageFor(client, guildId, channelId, categoryId);
	if (!coverage.covered) return;

	const snapshot = snapshotFromMessage(message);
	snapshots.set(message.id, snapshot);

	if (coverage.needsMedia && snapshot.attachments.length) {
		snapshot.attachments.forEach((attachment, index) => {
			downloadQueue.push(() => downloadAttachment(snapshot, attachment, index));
		});
		runQueue();
	}
}

function getSnapshot(messageId) {
	return snapshots.get(messageId) || null;
}

function putSnapshot(snapshot) {
	if (snapshot?.id) snapshots.set(snapshot.id, snapshot);
}

function dropSnapshot(messageId) {
	const snapshot = snapshots.get(messageId);
	snapshots.delete(messageId);
	// Once a message has been logged (or ruled out) its cached bytes are no
	// longer needed — free disk immediately rather than waiting for the sweep.
	if (snapshot?.guildId) {
		fsp
			.rm(path.join(CACHE_DIR, snapshot.guildId, messageId), {
				recursive: true,
				force: true,
			})
			.catch(() => {});
	}
}

async function sweep(client) {
	const now = Date.now();
	for (const [id, snapshot] of snapshots) {
		const ttlDays = guildCache.get(snapshot.guildId)?.config?.cacheTtlDays ?? DEFAULT_TTL_DAYS;
		if (now - (snapshot.cachedAt || 0) > ttlDays * 86400000) {
			snapshots.delete(id);
			fsp
				.rm(path.join(CACHE_DIR, snapshot.guildId, id), { recursive: true, force: true })
				.catch(() => {});
		}
	}
	// Sweep orphaned directories older than the largest configured TTL.
	let maxTtlDays = DEFAULT_TTL_DAYS;
	for (const entry of guildCache.values()) {
		if (entry.config?.cacheTtlDays) {
			maxTtlDays = Math.max(maxTtlDays, entry.config.cacheTtlDays);
		}
	}
	const cutoff = now - maxTtlDays * 86400000;
	try {
		const guilds = await fsp.readdir(CACHE_DIR).catch(() => []);
		for (const guildId of guilds) {
			const guildDir = path.join(CACHE_DIR, guildId);
			const msgs = await fsp.readdir(guildDir).catch(() => []);
			for (const msgId of msgs) {
				if (snapshots.has(msgId)) continue;
				const msgDir = path.join(guildDir, msgId);
				const stat = await fsp.stat(msgDir).catch(() => null);
				if (stat && stat.mtimeMs < cutoff) {
					await fsp.rm(msgDir, { recursive: true, force: true }).catch(() => {});
				}
			}
		}
	} catch (err) {
		log.warn(`Cache sweep failed: ${err.message}`);
	}
}

function stats() {
	return { snapshots: snapshots.size, queued: downloadQueue.length, active: activeDownloads };
}

module.exports = {
	CACHE_DIR,
	loadGuild,
	invalidateGuild,
	coverageFor,
	cacheMessage,
	getSnapshot,
	putSnapshot,
	dropSnapshot,
	sweep,
	stats,
	snapshotFromMessage,
};
