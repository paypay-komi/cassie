const { PermissionsBitField } = require("discord.js");
const { buildMessage, buildPanel } = require("../../../lib/v2Reply");
const { languageFor } = require("../../../lib/utility/language");
const { t } = require("../../../lib/utility/i18n");
const { ACCENT, ERROR } = require("../../../lib/utility/theme");
const { runPick } = require("../../../lib/utility/runText");
const { withKomiCarrot } = require("../../../lib/utility/komiCarrot");

module.exports = {
	commandId: "6b1bd11e-6ae1-45f9-a0ee-b5ccd19c2003",
	name: "pickmember",
	aliases: ["randmember"],
	description: "Pick a random server member, optionally from a role.",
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
		const result = await runPick(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		const text = withKomiCarrot(result.text, message.author?.id);
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
