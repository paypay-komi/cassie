const { PermissionsBitField } = require("discord.js");
const { buildMessage, buildPanel } = require("../../../lib/v2Reply");
const { languageFor } = require("../../../lib/utility/language");
const { t } = require("../../../lib/utility/i18n");
const { ACCENT, ERROR } = require("../../../lib/utility/theme");
const { runProfile } = require("../../../lib/utility/runText");

module.exports = {
	commandId: "decbd20f-4c5c-48da-bc3c-a6d2bdfa19e9",
	name: "botprofile",
	aliases: ["guildbot"],
	description: "Set Cassie's name, avatar, banner, or bio for this server.",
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
		const result = await runProfile(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		const text = result.text;
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
