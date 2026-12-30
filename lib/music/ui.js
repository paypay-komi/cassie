"use strict";

const { buildMessage } = require("../v2Reply");

const ACCENT = 0x5865f2;
const ERROR = 0xe05252;
const OK = 0x57f287;

function reply(message, text, color = ACCENT) {
	return message.reply(buildMessage(text, color));
}

function replyError(message, text) {
	return reply(message, text, ERROR);
}

function replyOk(message, text) {
	return reply(message, text, OK);
}

/** Reply with a Watch video button for the music Activity. */
function replyWithWatch(message, text, color = ACCENT, track = null) {
	const { withWatchButton } = require("./activity");
	return message.reply(withWatchButton(message.client, text, color, track));
}

module.exports = { reply, replyError, replyOk, replyWithWatch, ACCENT, ERROR, OK };
