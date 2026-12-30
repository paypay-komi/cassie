const { Events, MessageFlags } = require("discord.js");
const { WATCH_BUTTON, activityAvailable, canUseActivities, launch } = require("../lib/music/activity");
const { getPlayer } = require("../lib/music/player");

function quiet(interaction, content) {
	return interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
}

module.exports = {
	name: Events.InteractionCreate,
	description: "Open the music video Activity from the Watch video button",

	async execute(client, interaction) {
		if (!interaction.isButton() || interaction.customId !== WATCH_BUTTON) return;
		if (!interaction.guild || !activityAvailable(client)) return quiet(interaction, "The video Activity isn't available right now.");
		if (!canUseActivities(interaction)) return quiet(interaction, "You need the Use Activities permission in this channel.");
		const player = getPlayer(interaction.guildId);
		if (!player?.queue.current) return quiet(interaction, "Nothing is playing right now.");
		if (!(await launch(interaction)) && !interaction.replied) {
			await quiet(interaction, "I couldn't open the video Activity. Try again in a moment.");
		}
	},
};
