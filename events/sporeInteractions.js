const { Events } = require("discord.js");
const spores = require("../lib/spores");

module.exports = {
	name: Events.InteractionCreate,
	description: "spores: undo / echo / panel buttons (custom ids start with spore:)",

	async execute(client, interaction) {
		if (!interaction.customId?.startsWith("spore:")) return;
		await spores.onInteraction(interaction);
	},
};
