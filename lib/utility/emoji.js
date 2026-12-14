"use strict";

function parseCustomEmoji(input) {
	const match = String(input || "").trim().match(/^<(a)?:([a-zA-Z0-9_]{2,32}):(\d{15,25})>$/);
	if (!match) return null;
	const animated = Boolean(match[1]);
	const name = match[2];
	const id = match[3];
	const ext = animated ? "gif" : "png";
	return {
		animated,
		name,
		id,
		url: `https://cdn.discordapp.com/emojis/${id}.${ext}?size=256&quality=lossless`,
	};
}

module.exports = { parseCustomEmoji };
