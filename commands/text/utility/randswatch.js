const { PermissionsBitField } = require("discord.js");
const { buildMessage, buildPanel } = require("../../../lib/v2Reply");
const { languageFor } = require("../../../lib/utility/language");
const { t } = require("../../../lib/utility/i18n");
const { ACCENT, ERROR } = require("../../../lib/utility/theme");
const { runRandomColor } = require("../../../lib/utility/runText");
const { withKomiCarrot } = require("../../../lib/utility/komiCarrot");

module.exports = {
	commandId: "e88a9023-33e9-4f9d-9839-a64c9682f5c2",
	name: "randswatch",
	aliases: ["binkyswatch"],
	description: "Pick a random colour.",
	slash: false,
	dmUse: true,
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
		const result = await runRandomColor(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		const text = withKomiCarrot(result.text, message.author?.id);
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
