const fun = require("../../lib/localFun");
const { say } = require("../../lib/v2Panel");

module.exports = {
	commandId: "ab3d2e50-7299-4583-ae87-203cad7a4740",
	name: "dogfact",
	aliases: ["dogfacts"],
	description: "A dog fact from Cassie's own list.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	execute(message) {
		return message.reply(say(`## Dog fact\n${fun.pickOne(fun.DOG_FACTS)}`));
	},
};
