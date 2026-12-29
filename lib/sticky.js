// AI-assisted: sticky messages. Deletes the previous sticky and reposts it at
// the bottom of the channel after a short debounce, so it stays visible without
// spamming on every message.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { AttachmentBuilder } = require("discord.js");
const { getLogger } = require("./logger");

const log = getLogger("Sticky");

const ASSETS_DIR =
	process.env.STICKY_ASSETS_DIR ||
	path.join(os.tmpdir(), "cassie-sticky-assets");
const CACHE_TTL_MS = 15000;

const cache = new Map(); // channelId -> { at, sticky }
const timers = new Map(); // channelId -> timeout

function safeName(name, fallback) {
	return (
		String(name || fallback || "file")
			.replace(/[^\w.-]+/g, "_")
			.slice(0, 100) || "file"
	);
}

async function loadSticky(prisma, channelId) {
	const cached = cache.get(channelId);
	const now = Date.now();
	if (cached && now - cached.at < CACHE_TTL_MS) return cached.sticky;
	let sticky = null;
	try {
		sticky = await prisma.stickyMessage.findFirst({ where: { channelId } });
	} catch (err) {
		log.warn(`load failed for ${channelId}: ${err.message}`);
	}
	cache.set(channelId, { at: now, sticky });
	return sticky;
}

function invalidateChannel(channelId) {
	if (channelId) cache.delete(channelId);
	else cache.clear();
}

// Download the sticky's attachment URLs to disk once, so reposts upload real
// files instead of expired links. Pass the previously stored attachments to
// reuse their cached files for URLs that did not change.
async function downloadAssets(sticky, previous = []) {
	const list = Array.isArray(sticky.attachments) ? sticky.attachments : [];
	if (!list.length) {
		await removeAssets(sticky.id);
		return [];
	}
	const dir = path.join(ASSETS_DIR, sticky.id);
	await fsp.mkdir(dir, { recursive: true }).catch(() => {});

	const cached = new Map();
	for (const old of Array.isArray(previous) ? previous : []) {
		if (!old?.url || !old.filePath || old.failed) continue;
		const filePath = path.resolve(old.filePath);
		if (path.dirname(filePath) === path.resolve(dir) && fs.existsSync(filePath)) {
			cached.set(old.url, old);
		}
	}

	const out = [];
	for (let i = 0; i < list.length; i += 1) {
		const attachment = list[i] || {};
		const item = {
			name: attachment.name || `file${i}`,
			url: attachment.url || null,
			filePath: null,
			failed: false,
		};
		const reuse = attachment.url && cached.get(attachment.url);
		if (reuse) {
			item.filePath = reuse.filePath;
			item.name = attachment.name || reuse.name || item.name;
		} else if (attachment.url) {
			// Unique name so a new download never overwrites a reused file.
			const filePath = path.join(
				dir,
				`${i}_${Date.now().toString(36)}__${safeName(attachment.name, `file${i}`)}`,
			);
			try {
				const res = await fetch(attachment.url);
				if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
				await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(filePath));
				item.filePath = filePath;
			} catch (err) {
				item.failed = true;
				await fsp.rm(filePath, { force: true }).catch(() => {});
				log.warn(`asset download failed (${sticky.id}/${i}): ${err.message}`);
			}
		} else if (attachment.filePath && fs.existsSync(attachment.filePath)) {
			item.filePath = attachment.filePath;
		}
		out.push(item);
	}

	// Drop files for attachments that were removed or replaced.
	const kept = new Set(out.filter((a) => a.filePath).map((a) => path.resolve(a.filePath)));
	const entries = await fsp.readdir(dir).catch(() => []);
	for (const entry of entries) {
		const filePath = path.resolve(dir, entry);
		if (!kept.has(filePath)) await fsp.rm(filePath, { recursive: true, force: true }).catch(() => {});
	}
	return out;
}

async function deleteLast(client, sticky) {
	if (!sticky.lastMessageId) return;
	try {
		const channel = await client.channels
			.fetch(sticky.channelId)
			.catch(() => null);
		if (!channel?.isTextBased()) return;
		const message = await channel.messages
			.fetch(sticky.lastMessageId)
			.catch(() => null);
		if (message) await message.delete().catch(() => {});
	} catch {
		/* non-fatal */
	}
}

async function post(client, sticky) {
	const channel = await client.channels
		.fetch(sticky.channelId)
		.catch(() => null);
	if (!channel?.isTextBased()) return null;

	const attachments = Array.isArray(sticky.attachments) ? sticky.attachments : [];
	const files = [];
	const linkLines = [];
	for (const attachment of attachments) {
		if (attachment.filePath && fs.existsSync(attachment.filePath)) {
			files.push(
				new AttachmentBuilder(attachment.filePath, {
					name: attachment.name || path.basename(attachment.filePath),
				}),
			);
		} else if (attachment.url) {
			linkLines.push(attachment.url);
		}
	}

	let content = sticky.content || "";
	// Append fallback links only while the message stays within Discord's limit.
	for (const link of linkLines) {
		const next = content ? `${content}\n${link}` : link;
		if (next.length <= 2000) content = next;
	}
	const embeds = Array.isArray(sticky.embeds) ? sticky.embeds : [];
	if (!content && !embeds.length && !files.length) return null;

	const payload = {
		content: content || undefined,
		embeds,
		allowedMentions: { parse: [] },
	};
	if (files.length) payload.files = files;
	return channel.send(payload);
}

async function refresh(client, sticky) {
	if (!sticky?.enabled) return null;
	await deleteLast(client, sticky);
	const sent = await post(client, sticky);
	if (sent && client.db?.prisma) {
		await client.db.prisma.stickyMessage
			.update({ where: { id: sticky.id }, data: { lastMessageId: sent.id } })
			.catch(() => {});
		sticky.lastMessageId = sent.id;
	}
	return sent;
}

function schedule(client, sticky) {
	const channelId = sticky.channelId;
	const delay = Math.max(1, Number(sticky.debounceSeconds) || 5) * 1000;
	const existing = timers.get(channelId);
	if (existing) clearTimeout(existing);
	timers.set(
		channelId,
		setTimeout(async () => {
			timers.delete(channelId);
			try {
				const fresh = await client.db.prisma.stickyMessage
					.findFirst({ where: { channelId } })
					.catch(() => null);
				if (fresh?.enabled) await refresh(client, fresh);
			} catch (err) {
				log.warn(`scheduled refresh failed: ${err.message}`);
			}
		}, delay),
	);
}

async function removeAssets(id) {
	if (!id) return;
	await fsp
		.rm(path.join(ASSETS_DIR, id), { recursive: true, force: true })
		.catch(() => {});
}

module.exports = {
	ASSETS_DIR,
	loadSticky,
	invalidateChannel,
	downloadAssets,
	removeAssets,
	deleteLast,
	post,
	refresh,
	schedule,
};
