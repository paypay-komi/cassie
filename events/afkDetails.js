const { Events, MessageFlags } = require("discord.js");
const { getAfkSnapshot, buildDetailsContainer } = require("../lib/afkSummary");

module.exports = {
	name: Events.InteractionCreate,

	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		if (!interaction.customId.startsWith("afk_details:")) return;

		const token = interaction.customId.slice("afk_details:".length);
		const snapshot = getAfkSnapshot(token);
		const ephemeral = interaction.inGuild() ? MessageFlags.Ephemeral : undefined;

		if (!snapshot) {
			return interaction.reply({
				content: "These AFK details have expired.",
				flags: ephemeral,
			});
		}

		if (snapshot.userId !== interaction.user.id) {
			return interaction.reply({
				content: "This isn't your AFK summary.",
				flags: ephemeral,
			});
		}

		const flags =
			MessageFlags.IsComponentsV2 |
			(interaction.inGuild() ? MessageFlags.Ephemeral : 0);

		return interaction.reply({
			components: [buildDetailsContainer(snapshot)],
			flags,
			allowedMentions: { parse: [] },
		});
	},
};
