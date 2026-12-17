"use strict";
/**
 * Pure emote helpers for the echo spore. An "action" (hug, pat, ...) maps to a
 * list of triggers. A trigger is one of:
 *   - a unicode emoji, e.g. "🫂"
 *   - a custom emote NAME, e.g. "buno_hamster_hug" (any id)
 *   - a custom emote ID, e.g. "123456789012345678"
 */

const CUSTOM_RE = /<(a?):([A-Za-z0-9_]{2,32}):(\d{15,25})>/g;

/** Build a lookup from trigger -> action name. Unicode is kept as typed. */
function buildTriggerIndex(actions = {}) {
	const idx = new Map();
	for (const [action, triggers] of Object.entries(actions)) {
		for (const t of triggers || []) idx.set(String(t).toLowerCase(), action);
	}
	return idx;
}

/**
 * Find the first mapped emote in a message's text.
 * @returns {null | { action: string, kind: "custom"|"unicode", id?: string, name?: string, animated?: boolean, unicode?: string }}
 */
function findEmote(text, index) {
	if (!text || !index.size) return null;
	const hits = [];

	CUSTOM_RE.lastIndex = 0;
	let m;
	while ((m = CUSTOM_RE.exec(text))) {
		const [, a, name, id] = m;
		const action = index.get(name.toLowerCase()) || index.get(id);
		if (action) {
			hits.push({ pos: m.index, action, kind: "custom", id, name, animated: a === "a" });
		}
	}

	for (const [trigger, action] of index) {
		// custom names / ids are handled above; unicode triggers are non-ascii.
		if (/^[a-z0-9_]+$/.test(trigger)) continue;
		const pos = text.indexOf(trigger);
		if (pos !== -1) hits.push({ pos, action, kind: "unicode", unicode: trigger });
	}

	if (!hits.length) return null;
	hits.sort((a, b) => a.pos - b.pos);
	const best = { ...hits[0] };
	delete best.pos;
	return best;
}

/** The text the bot sends to "echo" an emote. */
function emoteText(e) {
	return e.kind === "custom" ? `<${e.animated ? "a" : ""}:${e.name}:${e.id}>` : e.unicode;
}

/**
 * Pack an emote into a button custom_id fragment (<= ~70 chars).
 *  custom:  c<a|s>:<name>:<id>     unicode: u:<emoji>
 */
function encodeEmote(e) {
	return e.kind === "custom"
		? `c${e.animated ? "a" : "s"}:${e.name}:${e.id}`
		: `u:${e.unicode}`;
}

function decodeEmote(s) {
	if (s.startsWith("u:")) return { kind: "unicode", unicode: s.slice(2) };
	const m = /^c([as]):([A-Za-z0-9_]{2,32}):(\d{15,25})$/.exec(s);
	if (!m) return null;
	return { kind: "custom", animated: m[1] === "a", name: m[2], id: m[3] };
}

/** Shape discord.js wants for ButtonBuilder#setEmoji. */
function buttonEmoji(e) {
	return e.kind === "custom"
		? { id: e.id, name: e.name, animated: !!e.animated }
		: e.unicode;
}

module.exports = {
	buildTriggerIndex, findEmote, emoteText, encodeEmote, decodeEmote, buttonEmoji, CUSTOM_RE,
};
