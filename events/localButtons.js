const { Events, MessageFlags } = require("discord.js");
const giveaways = require("../lib/giveawayFlow");
const polls = require("../lib/pollFlow");
const suggestions = require("../lib/suggestionFlow");
const buttonRoles = require("../lib/buttonRoleFlow");
const rounds = require("../lib/triviaRounds");

module.exports = {
	name: Events.InteractionCreate,
	description: "Buttons for local community features",
	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		const id = interaction.customId || "";
		try {
			if (id.startsWith("gw:")) return await giveaways.handleJoin(client, interaction);
			if (id.startsWith("poll:")) return await polls.handleVote(client, interaction);
			if (id.startsWith("sug:")) return await suggestions.handleButton(client, interaction);
			if (id.startsWith("brole:")) return await buttonRoles.handleButton(client, interaction);
			if (id.startsWith("trivia:")) {
				const [, roundId, picked] = id.split(":");
				const result = rounds.takeRound(roundId, interaction.user.id);
				if (result.error === "not_yours") {
					return interaction.reply({
						content: "This question belongs to someone else.",
						flags: MessageFlags.Ephemeral,
					});
				}
				if (result.error) {
					return interaction.reply({
						content: "That question expired.",
						flags: MessageFlags.Ephemeral,
					});
				}
				const correct = rounds.grade(result.round.correctIndex, Number(picked));
				return interaction.reply({
					content: correct ? "That's right." : "Not this time.",
					flags: MessageFlags.Ephemeral,
				});
			}
		} catch (err) {
			const log = require("../lib/logger").getLogger("LocalButtons");
			log.error("Button failed", err);
			if (!interaction.replied && !interaction.deferred) {
				await interaction.reply({
					content: "Something went wrong with that button.",
					flags: MessageFlags.Ephemeral,
				}).catch(() => {});
			}
		}
	},
};
