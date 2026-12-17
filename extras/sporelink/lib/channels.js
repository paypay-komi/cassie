"use strict";

function parseAllowedIds(raw) {
	return String(raw || "")
		.split(/[,\s]+/)
		.map((s) => s.trim())
		.filter(Boolean);
}

function nameLooksLikeLopMedia(name) {
	const n = String(name || "").toLowerCase();
	return n.includes("lop-media") || n.includes("shepherds-word");
}

/**
 * Allowed if the channel (or its parent thread-parent) is in ALLOWED_CHANNEL_IDS,
 * or — as a fallback — if the channel or parent name contains "lop-media".
 */
function isAllowedChannel(channel, allowedIds) {
	if (!channel) return false;
	const ids = allowedIds || [];
	const id = channel.id;
	const parentId = channel.parentId || channel.parent?.id || null;
	if (ids.length && (ids.includes(id) || (parentId && ids.includes(parentId)))) {
		return true;
	}
	if (nameLooksLikeLopMedia(channel.name)) return true;
	const parentName = channel.parent?.name;
	if (nameLooksLikeLopMedia(parentName)) return true;
	return false;
}

module.exports = { parseAllowedIds, nameLooksLikeLopMedia, isAllowedChannel };
