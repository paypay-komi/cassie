const { PermissionsBitField } = require("discord.js");
const { buildMessage, buildPanel } = require("../../../lib/v2Reply");
const { languageFor } = require("../../../lib/utility/language");
const { t } = require("../../../lib/utility/i18n");
const { ACCENT, ERROR } = require("../../../lib/utility/theme");
const { runAudit } = require("../../../lib/utility/runText");

module.exports = {
	commandId: "658d4a6a-06bf-4ad7-9b83-080d92b3d515",
	name: "auditlog",
	aliases: ["dashaudit"],
	description: "See who changed dashboard settings.",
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
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const lang = await languageFor(message);
		const tr = (key, vars) => t(lang, key, vars);
		const result = await runAudit(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		const text = result.text;
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
