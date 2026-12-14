const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { parseChoices, choose } = require("../../lib/fun/text");

module.exports = {
	commandId: "338bac53-abfd-4c59-b073-6e0eb132ce6e",
	name: "choose",
	// pawchoose, not hoppick: c.hoppick is the utility command that picks a member.
	aliases: ["pawchoose"],
	slash: false,
	description: "Let a paw hop between options separated by | or or.",
	category: CATEGORY,
	usage: "{prefix}choose tea | carrots",
	examples: ["{prefix}choose nap or binky or carrots"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const options = parseChoices(args.join(" "));
		if (options.length < 2) {
			return message.reply(say("🥕 I need at least two options to hop between. Try `c.choose tea | carrots`."));
		}
		const pick = choose(options, Math.random);
		return message.reply(say(`🐰 The paw lands on **${pick}**.`));
	},
};
