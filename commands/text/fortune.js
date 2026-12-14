const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { fortune, rareKomiNote } = require("../../lib/fun/text");

module.exports = {
	commandId: "900946d2-9ca4-4558-bfe1-0593b886fc7d",
	name: "fortune",
	aliases: ["fortunecookie"],
	slash: false,
	description: "Crack a bunny fortune cookie.",
	category: CATEGORY,
	usage: "{prefix}fortune",
	examples: ["{prefix}fortune"],
	requiredBotPermissions: PERMS,
	execute(message) {
		const line = fortune(Math.random);
		const extra = rareKomiNote(Math.random);
		const body = extra ? `${line}\n\n${extra}` : line;
		return message.reply(say(`🥠 **Fortune cookie**\n${body}`));
	},
};
