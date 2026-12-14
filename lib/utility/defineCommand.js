"use strict";

const { PermissionsBitField } = require("discord.js");
const { buildMessage, buildPanel } = require("../v2Reply");
const { languageFor } = require("./language");
const { t } = require("./i18n");
const { ACCENT, ERROR } = require("./theme");
const { withKomiCarrot } = require("./komiCarrot");

const CATEGORY = {
	name: "Utility",
	emoji: "🔧",
	description: "Practical tools and utilities.",
	order: 30,
};

function defineCommand(spec) {
	return {
		commandId: spec.commandId,
		name: spec.name,
		aliases: spec.aliases || [],
		description: spec.description,
		slash: false,
		dmUse: spec.dm !== false,
		category: CATEGORY,
		requiredBotPermissions: [
			PermissionsBitField.Flags.SendMessages,
			PermissionsBitField.Flags.ReadMessageHistory,
			PermissionsBitField.Flags.EmbedLinks,
			...(spec.botPerms || []),
		],
		requiredUserPermissions: spec.userPerms || [],
		permissions: spec.botOwner ? ["botOwner"] : undefined,
		async execute(message, args) {
			const lang = await languageFor(message);
			const tr = (key, vars) => t(lang, key, vars);
			const result = await spec.run(message, args, { lang, t: tr });
			if (!result || result.handled) return;
			if (result.raw) return message.reply(result.raw);
			const color = result.color ?? (result.error ? ERROR : ACCENT);
			const text = spec.komiEgg ? withKomiCarrot(result.text, message.author?.id) : result.text;
			if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
			return message.reply(buildMessage(text, color));
		},
	};
}

module.exports = { defineCommand, CATEGORY };
