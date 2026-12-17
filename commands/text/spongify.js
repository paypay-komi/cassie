const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { spongify } = require("../../lib/fun/text");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];

module.exports = {
	commandId: "2dc4bf44-8894-43b7-b921-20ee93e97c06",
	name: "spongify",
	aliases: ["spongecase"],
	slash: false,
	description: "Turn text into bouncy alternating letters.",
	category: CATEGORY,
	usage: "{prefix}spongify hello",
	examples: ["{prefix}spongify carrots please"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const text = args.join(" ").trim();
		if (!text) return message.reply(buildMessage("Give me some words to spongify. `c.spongify hello`", ACCENT));
		if (text.length > 400) return message.reply(buildMessage("That's a lot of letters. Keep it under 400 characters.", ACCENT));
		return message.reply(buildMessage(spongify(text), ACCENT));
	},
};
