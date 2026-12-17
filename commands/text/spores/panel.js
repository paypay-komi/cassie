const { PermissionsBitField } = require("discord.js");
const { panelRows } = require("../../../lib/spores/panel");

module.exports = {
	commandId: "b3817bea-91c2-4548-afe9-561ae7c18a49",
	name: "panel",
	description: "Post the spore button panel in this channel",
	parent: "spores",
	aliases: ["post"],
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message) {
		return message.reply({
			content: "🍄 **spore panel**: one tap, no typing",
			components: panelRows(),
			allowedMentions: { parse: [] },
		});
	},
};
