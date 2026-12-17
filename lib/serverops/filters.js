// Pure burrow automod checks: emoji spam, profanity preset, phishing,
// invite allow-list, repeat-offender timeout, and special-channel rules.

const BANNED = new Set([
	"fuck", "fucking", "fucker", "shit", "bitch", "asshole", "bastard",
	"dick", "cock", "pussy", "slut", "whore", "cunt",
	"nigger", "nigga", "faggot", "fag", "retard", "tranny", "kike", "spic", "chink", "dyke",
]);

const SAFE_HOSTS = new Set([
	"discord.com",
	"discord.gg",
	"discordapp.com",
	"discord.media",
	"discord.co",
	"discordstatus.com",
	"discord.new",
	"steamcommunity.com",
	"steampowered.com",
]);

function clamp(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function countEmoji(text) {
	const raw = String(text || "");
	const custom = raw.match(/<a?:\w+:\d+>/g) || [];
	const stripped = raw.replace(/<a?:\w+:\d+>/g, " ");
	const uni = stripped.match(/\p{Extended_Pictographic}/gu) || [];
	return custom.length + uni.length;
}

function testEmojiSpam(content, filter = {}) {
	const threshold = clamp(filter.threshold, 6, 2, 80);
	return countEmoji(content) >= threshold;
}

// Burst of emoji-heavy messages inside a short window.
function pushEmojiBurst(entry, content, filter = {}, now = Date.now()) {
	const windowMs = clamp(filter.window, 8, 2, 120) * 1000;
	const threshold = clamp(filter.threshold, 4, 2, 20);
	const heavy = countEmoji(content) >= 3;
	const fresh = !entry || now - entry.firstAt > windowMs;
	const next = fresh
		? { count: heavy ? 1 : 0, firstAt: now }
		: { count: entry.count + (heavy ? 1 : 0), firstAt: entry.firstAt };
	return { entry: next, triggered: heavy && next.count >= threshold };
}

function normalizeLetters(text) {
	return String(text || "")
		.toLowerCase()
		.replace(/[@4]/g, "a")
		.replace(/0/g, "o")
		.replace(/[1!]/g, "i")
		.replace(/3/g, "e")
		.replace(/[$5]/g, "s")
		.replace(/7/g, "t");
}

function collapseSpacedLetters(text) {
	return text.replace(/\b(?:[a-z][^a-z]+){2,}[a-z]\b/g, (chunk) => chunk.replace(/[^a-z]/g, ""));
}

function testProfanity(content) {
	const norm = collapseSpacedLetters(normalizeLetters(content));
	const words = norm.match(/[a-z]+/g) || [];
	return words.some((word) => BANNED.has(word));
}

function hostOf(raw) {
	const text = String(raw || "").trim();
	if (!text) return "";
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
		return url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
	} catch {
		return "";
	}
}

function hostIsSafe(host) {
	if (!host) return false;
	if (SAFE_HOSTS.has(host)) return true;
	for (const safe of SAFE_HOSTS) {
		if (host.endsWith(`.${safe}`)) return true;
	}
	return false;
}

function phishingReason(url) {
	const raw = String(url || "").toLowerCase();
	if (raw.includes("xn--")) return "punycode host";
	const host = hostOf(url);
	if (!host) return null;
	if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return "ip address";
	if (host.startsWith("xn--")) return "punycode host";
	if (hostIsSafe(host)) return null;
	if (host.includes("discord") || /disc[o0]rd|dlscord|discorcl|discrod/.test(host)) return "discord lookalike";
	if (/steam|stear/.test(host)) return "steam lookalike";
	if (/(nitro|free[-.]?gift|airdrop|discord[-.]?gift)/.test(host)) return "gift bait";
	const path = String(url).toLowerCase();
	if (/(free[-_]?nitro|discord[-_]?gift|nitro[-_]?giveaway)/.test(path)) return "gift bait";
	return null;
}

function testPhishing(content) {
	const urls = String(content || "").match(/(?:https?:\/\/|www\.)[^\s<>()]+/gi) || [];
	for (const url of urls) {
		const reason = phishingReason(url);
		if (reason) return { hit: true, reason };
	}
	return { hit: false, reason: null };
}

const INVITE_RE = /(?:discord\.gg|(?:discord(?:app)?\.com)\/invite)\/([a-z0-9-]+)/gi;

function findInviteCodes(content) {
	const codes = [];
	for (const match of String(content || "").matchAll(INVITE_RE)) {
		const code = match[1].toLowerCase();
		if (!codes.includes(code)) codes.push(code);
	}
	return codes;
}

function decideInvites({ content, channelId, roleIds = [], ownGuildId, codeGuilds = {}, config = {} }) {
	if (!config.enabled) return { blocked: false, codes: [] };
	if ((config.channelAllow || []).includes(channelId)) return { blocked: false, codes: [] };
	if ((roleIds || []).some((id) => (config.roleAllow || []).includes(id))) return { blocked: false, codes: [] };
	const codes = findInviteCodes(content);
	if (!codes.length) return { blocked: false, codes: [] };
	const alliedGuilds = new Set(config.alliedGuildIds || []);
	const alliedCodes = new Set((config.alliedCodes || []).map((c) => String(c).toLowerCase()));
	const blocked = [];
	for (const code of codes) {
		if (alliedCodes.has(code)) continue;
		const guildId = codeGuilds[code];
		if (config.allowOwn !== false && guildId && guildId === ownGuildId) continue;
		if (guildId && alliedGuilds.has(guildId)) continue;
		blocked.push(code);
	}
	return { blocked: blocked.length > 0, codes: blocked };
}

function nextStrike(prev, config = {}, now = Date.now()) {
	const decayMs = clamp(config.decayHours, 24, 1, 24 * 30) * 3600 * 1000;
	const limit = clamp(config.timeoutStrikes, 3, 1, 20);
	const seconds = clamp(config.timeoutSeconds, 600, 30, 28 * 24 * 3600);
	let strikes = Number(prev?.strikes) || 0;
	const last = prev?.lastAt ? new Date(prev.lastAt).getTime() : NaN;
	if (Number.isFinite(last) && now - last >= decayMs) strikes = 0;
	strikes += 1;
	return {
		strikes,
		timeout: strikes >= limit,
		seconds,
		lastAt: new Date(now),
	};
}

function attachmentKind(file) {
	const type = String(file?.contentType || "");
	const name = String(file?.name || "");
	if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name)) return "image";
	if (type.startsWith("video/") || /\.(mp4|webm|mov|mkv)$/i.test(name)) return "video";
	if (file) return "file";
	return "";
}

function checkSpecialChannel(rule, message) {
	const mode = String(rule?.mode || "");
	const files = message?.attachments || [];
	const kinds = files.map(attachmentKind);
	const stickers = Number(message?.stickers) || 0;
	const hasLink = /(?:https?:\/\/|www\.)\S+/i.test(message?.content || "");
	if (mode === "images") {
		const ok = kinds.length > 0 && kinds.every((k) => k === "image");
		return ok ? { ok: true } : { ok: false, reason: "this burrow only keeps pictures" };
	}
	if (mode === "videos") {
		const ok = kinds.some((k) => k === "video");
		return ok ? { ok: true } : { ok: false, reason: "this burrow only keeps videos" };
	}
	if (mode === "files") {
		return kinds.length ? { ok: true } : { ok: false, reason: "this burrow only keeps files" };
	}
	if (mode === "stickers") {
		return stickers > 0 ? { ok: true } : { ok: false, reason: "this burrow only keeps stickers" };
	}
	if (mode === "links") {
		return hasLink ? { ok: true } : { ok: false, reason: "this burrow only keeps links" };
	}
	return { ok: true };
}

function automodExempt(flags = {}) {
	return Boolean(flags.manageGuild || flags.manageMessages || flags.administrator);
}

const CHANNEL_MODES = ["images", "videos", "files", "stickers", "links"];

module.exports = {
	BANNED,
	clamp,
	countEmoji,
	testEmojiSpam,
	pushEmojiBurst,
	testProfanity,
	phishingReason,
	testPhishing,
	findInviteCodes,
	decideInvites,
	nextStrike,
	attachmentKind,
	checkSpecialChannel,
	automodExempt,
	CHANNEL_MODES,
};
