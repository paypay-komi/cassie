const { Events, MessageFlags } = require("discord.js");
const giveaways = require("../lib/giveawayFlow");
const polls = require("../lib/pollFlow");
const suggestions = require("../lib/suggestionFlow");
const buttonRoles = require("../lib/buttonRoleFlow");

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
