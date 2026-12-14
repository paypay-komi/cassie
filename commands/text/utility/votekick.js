const { PermissionsBitField } = require("discord.js");
const { buildMessage, buildPanel } = require("../../../lib/v2Reply");
const { languageFor } = require("../../../lib/utility/language");
const { t } = require("../../../lib/utility/i18n");
const { ACCENT, ERROR } = require("../../../lib/utility/theme");
const { runVoteKick } = require("../../../lib/utility/runRoom");

module.exports = {
	commandId: "5e55b4ce-f190-40a1-9a5e-40c38cf17614",
	name: "votekick",
	aliases: ["thumpkick"],
	description: "Vote to hop someone out of a voice channel.",
	slash: false,
	dmUse: false,
	category: {
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		const lang = await languageFor(message);
		const tr = (key, vars) => t(lang, key, vars);
		const result = await runVoteKick(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		const text = result.text;
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
