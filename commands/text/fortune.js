const fun = require("../../lib/localFun");
const { say } = require("../../lib/v2Panel");

module.exports = {
	commandId: "36b3c123-5789-41bd-a611-563551806e7a",
	name: "fortune",
	aliases: ["lucky"],
	description: "Open a short local fortune.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	execute(message) {
		return message.reply(say(`## Fortune\n${fun.pickOne(fun.FORTUNES)}`));
	},
};
