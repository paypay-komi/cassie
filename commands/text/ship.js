const fun = require("../../lib/localFun");
const { say, ERR } = require("../../lib/v2Panel");

module.exports = {
	commandId: "b923c8eb-64c8-4e0b-9b00-f82b685ad298",
	name: "ship",
	aliases: ["love"],
	description: "See a playful compatibility score for two people.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	async execute(message) {
		const mentioned = [...message.mentions.users.values()].filter((user) => !user.bot);
		let left = message.author;
		let right = mentioned[0];
		if (mentioned.length >= 2) {
			left = mentioned[0];
			right = mentioned[1];
		}
		if (!right || left.id === right.id) {
			return message.reply(say("Mention one other person, or two people.", ERR));
		}
		const score = fun.shipScore(left.username, right.username);
		const name = fun.shipName(left.username, right.username);
		const filled = Math.round(score / 10);
		const bar = "❤".repeat(filled) + "♡".repeat(10 - filled);
		return message.reply(say([
			`## ${left.username} + ${right.username}`,
			`**${name}**`,
			`${bar} **${score}%**`,
			fun.shipLine(score),
		].join("\n")));
	},
};
