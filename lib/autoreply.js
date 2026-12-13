function escapeRegExp(value) {
	return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matches(trigger, content, mode) {
	const t = String(trigger || "").toLowerCase().trim();
	const c = String(content || "").toLowerCase().trim();
	if (t.length < 2 || !c) return false;
	if (mode === "exact") return c === t;
	if (mode === "starts") return c.startsWith(t);
	if (/^[\p{L}\p{N}]+$/u.test(t)) {
		const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(t)}([^\\p{L}\\p{N}]|$)`, "iu");
		return re.test(c);
	}
	return c.includes(t);
}

function parseAutoReply(args) {
	const tokens = [...(args || [])];
	let matchMode = "contains";
	const kept = [];
	for (const token of tokens) {
		if (token === "--exact") matchMode = "exact";
		else if (token === "--starts") matchMode = "starts";
		else kept.push(token);
	}
	const parts = kept.join(" ").split("|").map((s) => s.trim());
	if (parts.length < 2) return { error: "usage" };
	const trigger = parts[0].slice(0, 80);
	const response = parts.slice(1).join("|").trim().slice(0, 500);
	if (trigger.length < 2 || !response) return { error: "usage" };
	return { trigger, response, matchMode };
}

function pickReply(rows, content) {
	for (const row of rows) {
		if (row.enabled === false) continue;
		if (matches(row.trigger, content, row.matchMode)) return row;
	}
	return null;
}

const cache = new Map();
const recent = new Map();

async function repliesFor(prisma, guildId, now = Date.now()) {
	const hit = cache.get(guildId);
	if (hit && hit.expires > now) return hit.rows;
	const rows = await prisma.autoReply.findMany({
		where: { guildId, enabled: true },
		orderBy: { createdAt: "asc" },
	});
	cache.set(guildId, { rows, expires: now + 15_000 });
	return rows;
}

function invalidateReplies(guildId) {
	cache.delete(guildId);
}

function cooledDown(key, now = Date.now(), gapMs = 8_000) {
	if ((recent.get(key) || 0) > now) return false;
	recent.set(key, now + gapMs);
	return true;
}

module.exports = {
	matches,
	parseAutoReply,
	pickReply,
	repliesFor,
	invalidateReplies,
	cooledDown,
};
