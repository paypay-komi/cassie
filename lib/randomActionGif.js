const path = require("path");
const fs = require("fs");
const db = require("../db");

const BASE = (
	process.env.BASE_URL || "https://nekomi.tailef6033.ts.net"
).replace(/\/+$/, "");
const GIF_DIR = "L:\\reactiongifs";
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();

async function getActionGifs(action) {
	const cached = cache.get(action);
	if (cached && cached.expires > Date.now()) return cached.items;

	const items = await db.prisma.reactionGif.findMany({
		where: { actions: { has: action } },
		select: { id: true, fileType: true },
	});
	cache.set(action, { items, expires: Date.now() + CACHE_TTL });
	return items;
}

async function getRandomActionGif(action, { maxSize = 0 } = {}) {
	const items = await getActionGifs(action);
	if (items.length === 0) return null;

	let fallback = null;
	const start = Math.floor(Math.random() * items.length);
	for (let i = 0; i < items.length; i++) {
		const gif = items[(start + i) % items.length];
		const filePath = path.join(GIF_DIR, `${gif.id}.${gif.fileType}`);
		try {
			const stat = await fs.promises.stat(filePath);
			if (!stat.isFile()) continue;
			const result = {
				url: `${BASE}/reactiongifs/${gif.id}.${gif.fileType}`,
				id: gif.id,
				fileType: gif.fileType,
				filePath,
				size: stat.size,
			};
			fallback ??= result;
			if (maxSize <= 0 || stat.size <= maxSize) return result;
		} catch {
			continue;
		}
	}

	if (!fallback) cache.delete(action);
	return fallback;
}

module.exports = { getRandomActionGif };
