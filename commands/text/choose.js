const fun = require("../../lib/localFun");
const { say, ERR } = require("../../lib/v2Panel");

module.exports = {
	commandId: "60cf8163-7525-40df-ae41-ef9f2c052593",
	name: "choose",
	description: "Pick one option. Separate choices with commas or |.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	async execute(message, args) {
		const options = fun.parseChoices(args.join(" "));
		if (!options) return message.reply(say("Give at least two choices, separated by commas or `|`.", ERR));
		return message.reply(say(`I pick **${fun.choose(options)}**.`));
	},
};
