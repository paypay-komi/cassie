// AI-assisted: pure, testable logic for the deleted/edited message logging
// system. No Discord client required here — the engine in deletedMessageLog.js
// uses these helpers to evaluate filters/scopes and build payloads.
const LINK_RE = /https?:\/\/[^\s<>"'`]+/i;
const GIF_NAME_RE = /\.gif$/i;
const IMAGE_NAME_RE = /\.(png|jpe?g|webp|bmp|tiff?)$/i;
const VIDEO_NAME_RE = /\.(mp4|mov|webm|mkv|avi|m4v)$/i;
const AUDIO_NAME_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i;

const MEDIA_TYPES = ["image", "video", "gif", "audio", "file", "sticker", "embed", "spoiler"];
const AUTHOR_MODES = ["any", "bots", "humans"];
const TEXT_MODES = ["any", "required", "only", "none"];
const LINK_MODES = ["any", "required", "none"];
const SCOPE_TARGETS = ["channels", "categories", "users", "roles"];

const DEFAULT_FILTERS = Object.freeze({
	text: "any", // any | required | only | none
	links: "any", // any | required | none
	media: [], // require ANY of these media types
	minAttachments: 0,
	author: "any", // any | bots | humans
	keywords: [],
	regex: null,
});

const DEFAULT_SCOPES = Object.freeze({
	channels: { mode: "exclude", ids: [] },
	categories: { mode: "exclude", ids: [] },
	users: { mode: "exclude", ids: [] },
	roles: { mode: "exclude", ids: [] },
});

const ID_RE = /^\d{17,20}$/;

function toIdArray(value, limit = 100) {
	if (!Array.isArray(value)) return [];
	const out = [];
	for (const entry of value) {
		const id = String(entry).trim();
		if (ID_RE.test(id) && !out.includes(id)) out.push(id);
		if (out.length >= limit) break;
	}
	return out;
}

function normalizeFilters(input) {
	const src = input && typeof input === "object" ? input : {};
	const text = TEXT_MODES.includes(src.text) ? src.text : "any";
	const links = LINK_MODES.includes(src.links) ? src.links : "any";
	const author = AUTHOR_MODES.includes(src.author) ? src.author : "any";
	const media = Array.isArray(src.media)
		? [...new Set(src.media.map((m) => String(m).toLowerCase()).filter((m) => MEDIA_TYPES.includes(m)))]
		: [];
	const minAttachments = Math.max(0, Math.min(50, Number.parseInt(src.minAttachments, 10) || 0));
	const keywords = Array.isArray(src.keywords)
		? src.keywords.map((k) => String(k).trim().slice(0, 100)).filter(Boolean).slice(0, 100)
		: [];
	let regex = null;
	if (src.regex) {
		const value = String(src.regex).slice(0, 500);
		try {
			new RegExp(value);
			regex = value;
		} catch {
			regex = null;
		}
	}
	return { text, links, media, minAttachments, author, keywords, regex };
}

function normalizeScopes(input) {
	const src = input && typeof input === "object" ? input : {};
	const out = {};
	for (const target of SCOPE_TARGETS) {
		const entry = src[target] && typeof src[target] === "object" ? src[target] : {};
		const mode = entry.mode === "allow" ? "allow" : "exclude";
		out[target] = { mode, ids: toIdArray(entry.ids) };
	}
	return out;
}

function classifyAttachment(attachment) {
	const type = String(attachment?.contentType || "").toLowerCase();
	const name = String(attachment?.name || "");
	if (type === "image/gif" || GIF_NAME_RE.test(name)) return "gif";
	if (type.startsWith("image/") || IMAGE_NAME_RE.test(name)) return "image";
	if (type.startsWith("video/") || VIDEO_NAME_RE.test(name)) return "video";
	if (type.startsWith("audio/") || AUDIO_NAME_RE.test(name)) return "audio";
	return "file";
}

// Build a normalized "shape" describing a message, used for filter matching.
function messageShape(snapshot) {
	const attachments = Array.isArray(snapshot?.attachments) ? snapshot.attachments : [];
	const embeds = Array.isArray(snapshot?.embeds) ? snapshot.embeds : [];
	const stickers = Array.isArray(snapshot?.stickers) ? snapshot.stickers : [];
	const content = String(snapshot?.content || "");

	const types = new Set();
	let spoiler = false;
	for (const attachment of attachments) {
		types.add(classifyAttachment(attachment));
		if (attachment?.spoiler) spoiler = true;
	}
	if (embeds.length) types.add("embed");
	if (stickers.length) types.add("sticker");
	if (spoiler) types.add("spoiler");

	const hasText = content.trim().length > 0;
	const hasLinks = LINK_RE.test(content) || embeds.some((e) => e?.url);
	const hasAttachments = attachments.length > 0;
	const hasOther = hasAttachments || embeds.length > 0 || stickers.length > 0;

	return {
		content,
		hasText,
		hasLinks,
		hasAttachments,
		hasOther,
		attachmentCount: attachments.length,
		types,
		authorBot: Boolean(snapshot?.authorBot),
		authorWebhook: Boolean(snapshot?.authorWebhook),
		authorId: snapshot?.authorId || null,
		authorRoleIds: Array.isArray(snapshot?.authorRoleIds) ? snapshot.authorRoleIds : [],
		channelId: snapshot?.channelId || null,
		categoryId: snapshot?.categoryId || null,
	};
}

function matchesFilters(shape, filters) {
	const f = normalizeFilters(filters);

	if (f.text === "required" && !shape.hasText) return false;
	if (f.text === "only" && (shape.hasText === false || shape.hasOther)) return false;
	if (f.text === "none" && shape.hasText) return false;

	if (f.links === "required" && !shape.hasLinks) return false;
	if (f.links === "none" && shape.hasLinks) return false;

	if (f.media.length && !f.media.some((type) => shape.types.has(type))) {
		return false;
	}

	if (f.minAttachments && shape.attachmentCount < f.minAttachments) return false;

	if (f.author === "bots" && !(shape.authorBot || shape.authorWebhook)) return false;
	if (f.author === "humans" && (shape.authorBot || shape.authorWebhook)) return false;

	if (f.keywords.length) {
		const lower = shape.content.toLowerCase();
		if (!f.keywords.some((k) => lower.includes(k.toLowerCase()))) return false;
	}

	if (f.regex) {
		try {
			if (!new RegExp(f.regex).test(shape.content)) return false;
		} catch {
			/* ignore invalid regex at match time */
		}
	}

	return true;
}

function scopeMatches(shape, scope, target) {
	if (!scope?.ids?.length) return true;
	let ids;
	if (target === "channels") ids = shape.channelId ? [shape.channelId] : [];
	else if (target === "categories") ids = shape.categoryId ? [shape.categoryId] : [];
	else if (target === "users") ids = shape.authorId ? [shape.authorId] : [];
	else ids = shape.authorRoleIds;
	const hit = ids.some((id) => scope.ids.includes(id));
	return scope.mode === "allow" ? hit : !hit;
}

function matchesScopes(shape, scopes) {
	const s = normalizeScopes(scopes);
	return (
		scopeMatches(shape, s.channels, "channels") &&
		scopeMatches(shape, s.categories, "categories") &&
		scopeMatches(shape, s.users, "users") &&
		scopeMatches(shape, s.roles, "roles")
	);
}

function matchesDestination(shape, destination) {
	return (
		matchesFilters(shape, destination?.filters) &&
		matchesScopes(shape, destination?.scopes)
	);
}

// Whether a channel is within a destination's channel/category scope. Used to
// decide whether to pre-cache a message (user/role scopes are ignored here).
function channelCoveredByScopes(scopes, channelId, categoryId) {
	const s = normalizeScopes(scopes);
	if (s.channels.ids.length) {
		const hit = s.channels.ids.includes(channelId);
		if (s.channels.mode === "allow" ? !hit : hit) return false;
	}
	if (s.categories.ids.length) {
		const hit = categoryId ? s.categories.ids.includes(categoryId) : false;
		if (s.categories.mode === "allow" ? !hit : hit) return false;
	}
	return true;
}

const MEDIA_LABELS = {
	image: "Images",
	video: "Videos",
	gif: "GIFs",
	audio: "Audio",
	file: "Files",
	sticker: "Stickers",
	embed: "Embeds",
	spoiler: "Spoiler media",
};

// Short human-readable labels describing a destination's filters (for the UI).
function describeFilters(destination) {
	const f = normalizeFilters(destination?.filters);
	const s = normalizeScopes(destination?.scopes);
	const labels = [];
	if (f.text === "only") labels.push("Text-only");
	else if (f.text === "required") labels.push("Contains text");
	else if (f.text === "none") labels.push("No text");
	if (f.links === "required") labels.push("Links");
	else if (f.links === "none") labels.push("No links");
	for (const type of f.media) labels.push(MEDIA_LABELS[type] || type);
	if (f.minAttachments) labels.push(`${f.minAttachments}+ attachments`);
	if (f.author === "bots") labels.push("Bots/webhooks");
	else if (f.author === "humans") labels.push("Humans only");
	if (f.keywords.length) labels.push(`${f.keywords.length} keyword(s)`);
	if (f.regex) labels.push("Regex");
	for (const target of SCOPE_TARGETS) {
		const scope = s[target];
		if (scope.ids.length) {
			labels.push(`${scope.mode === "allow" ? "Only" : "Except"} ${scope.ids.length} ${target}`);
		}
	}
	return labels;
}

const PRESETS = {
	everything: {
		label: "Everything",
		description: "Log every deleted message with text, media and metadata.",
		destination: {
			name: "Deleted Messages",
			includeText: true,
			includeAttachments: true,
			includeEmbeds: true,
			filters: { ...DEFAULT_FILTERS },
			scopes: {},
		},
	},
	media_only: {
		label: "Media only",
		description: "Only images, videos and GIFs, with the original text excluded.",
		destination: {
			name: "Deleted Media",
			includeText: false,
			includeAttachments: true,
			includeEmbeds: false,
			filters: { ...DEFAULT_FILTERS, media: ["image", "video", "gif"] },
			scopes: {},
		},
	},
	text_only: {
		label: "Text only",
		description: "Only text messages (no attachments), including the content.",
		destination: {
			name: "Deleted Text",
			includeText: true,
			includeAttachments: false,
			includeEmbeds: false,
			filters: { ...DEFAULT_FILTERS, text: "only" },
			scopes: {},
		},
	},
	links: {
		label: "Links",
		description: "Messages that contain links, with content included.",
		destination: {
			name: "Deleted Links",
			includeText: true,
			includeAttachments: false,
			filters: { ...DEFAULT_FILTERS, links: "required" },
			scopes: {},
		},
	},
};

module.exports = {
	LINK_RE,
	MEDIA_TYPES,
	AUTHOR_MODES,
	TEXT_MODES,
	LINK_MODES,
	SCOPE_TARGETS,
	DEFAULT_FILTERS,
	DEFAULT_SCOPES,
	PRESETS,
	toIdArray,
	normalizeFilters,
	normalizeScopes,
	classifyAttachment,
	messageShape,
	matchesFilters,
	matchesScopes,
	matchesDestination,
	channelCoveredByScopes,
	describeFilters,
};
