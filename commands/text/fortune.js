const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { fortune, rareKomiNote } = require("../../lib/fun/text");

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
	commandId: "900946d2-9ca4-4558-bfe1-0593b886fc7d",
	name: "fortune",
	aliases: ["fortunecookie"],
	slash: false,
	description: "Crack a fortune cookie.",
	category: CATEGORY,
	usage: "{prefix}fortune",
	examples: ["{prefix}fortune"],
	requiredBotPermissions: PERMS,
	execute(message) {
		const line = fortune(Math.random);
		const extra = rareKomiNote(Math.random);
		const body = extra ? `${line}\n\n${extra}` : line;
		return message.reply(buildMessage(`🥠 **Fortune cookie**\n${body}`, ACCENT));
	},
};
