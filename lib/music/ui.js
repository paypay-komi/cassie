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

module.exports = { reply, replyError, replyOk, ACCENT, ERROR, OK };
