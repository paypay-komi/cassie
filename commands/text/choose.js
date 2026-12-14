const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const { PermissionsBitField } = require("discord.js");
const PERMS = [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.EmbedLinks];
const { say } = require("../../lib/fun/present");
const { parseChoices, choose } = require("../../lib/fun/text");

module.exports = {
	commandId: "338bac53-abfd-4c59-b073-6e0eb132ce6e",
	name: "choose",
	// pickoption alias; pickmember is the utility command that picks a member
	aliases: ["pickoption"],
	slash: false,
	description: "Pick randomly between options separated by | or or.",
	category: CATEGORY,
	usage: "{prefix}choose tea | coffee",
	examples: ["{prefix}choose nap or walk or snacks"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const options = parseChoices(args.join(" "));
		if (options.length < 2) {
			return message.reply(say("I need at least two options. Try `c.choose tea | coffee`."));
		}
		const pick = choose(options, Math.random);
		return message.reply(say(`I pick **${pick}**.`));
	},
};
