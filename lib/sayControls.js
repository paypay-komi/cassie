// AI-assisted: Edit/Delete buttons attached to c.say webhook messages.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

function sayControlsRow(invokerId) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`say:edit:${invokerId}`)
			.setLabel("Edit")
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`say:delete:${invokerId}`)
			.setLabel("Delete")
			.setStyle(ButtonStyle.Danger),
	);
}

module.exports = { sayControlsRow };
