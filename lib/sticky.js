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
			.replace(/[^\w.\-]+/g, "_")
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
// files instead of expired links.
async function downloadAssets(sticky) {
	const list = Array.isArray(sticky.attachments) ? sticky.attachments : [];
	if (!list.length) return [];
	const dir = path.join(ASSETS_DIR, sticky.id);
	await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
	await fsp.mkdir(dir, { recursive: true }).catch(() => {});
	const out = [];
	for (let i = 0; i < list.length; i += 1) {
		const attachment = list[i] || {};
		const item = {
			name: attachment.name || `file${i}`,
			url: attachment.url || null,
			filePath: null,
			failed: false,
		};
		if (attachment.url) {
			try {
				const res = await fetch(attachment.url);
				if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
				const filePath = path.join(
					dir,
					`${i}__${safeName(attachment.name, `file${i}`)}`,
				);
				await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(filePath));
				item.filePath = filePath;
			} catch (err) {
				item.failed = true;
				log.warn(`asset download failed (${sticky.id}/${i}): ${err.message}`);
			}
		} else if (attachment.filePath && fs.existsSync(attachment.filePath)) {
			item.filePath = attachment.filePath;
		}
		out.push(item);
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
	if (linkLines.length) content = `${content ? `${content}\n` : ""}${linkLines.join("\n")}`;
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
