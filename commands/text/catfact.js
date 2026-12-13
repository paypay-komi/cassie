const fun = require("../../lib/localFun");
const { say } = require("../../lib/v2Panel");

module.exports = {
	commandId: "2aa6b3a4-77b6-4efb-a540-a920a693ae13",
	name: "catfact",
	aliases: ["catfacts"],
	description: "A cat fact from Cassie's own list.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	execute(message) {
		return message.reply(say(`## Cat fact\n${fun.pickOne(fun.CAT_FACTS)}`));
	},
};
