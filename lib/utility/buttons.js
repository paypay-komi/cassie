"use strict";

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

function row(buttons) {
	return new ActionRowBuilder().addComponents(buttons);
}

function button(customId, label, style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId(customId).setLabel(String(label).slice(0, 80)).setStyle(style);
}

module.exports = { row, button, ButtonStyle };
