const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const crypto = require("crypto");
const trivia = require("../../lib/trivia");
const rounds = require("../../lib/triviaRounds");
const { panel } = require("../../lib/v2Panel");

module.exports = {
	commandId: "7f48cf2c-af39-4951-9a3b-ede465ebf152",
	name: "trivia",
	description: "Answer a multiple-choice question from Cassie's own set.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	async execute(message) {
		const dealt = trivia.draw();
		const id = crypto.randomUUID();
		const correctIndex = dealt.choices.findIndex((choice) => choice.correct);
		rounds.openRound({ id, userId: message.author.id, correctIndex });
		const letters = ["A", "B", "C", "D"];
		const lines = [`## Trivia`, dealt.q, ...dealt.choices.map((choice, i) => `**${letters[i]}.** ${choice.label}`)];
		const row = new ActionRowBuilder();
		dealt.choices.forEach((choice, i) => {
			row.addComponents(
				new ButtonBuilder()
					.setCustomId(`trivia:${id}:${i}`)
					.setLabel(letters[i])
					.setStyle(ButtonStyle.Primary),
			);
		});
		return message.reply(panel(`${lines.join("\n")}\n\nOnly you can answer. You have 30 seconds.`, [row]));
	},
};
