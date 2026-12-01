const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
} = require("discord.js");
const { renderGuildThemeMessage } = require("../themes");

const COLORS = {
	primary: 0x5865f2,
	success: 0x57f287,
	danger: 0xed4245,
	warning: 0xfee75c,
	neutral: 0x2b2d31,
};

function embed(title, description, color = COLORS.primary) {
	return new EmbedBuilder()
		.setTitle(title)
		.setDescription(description)
		.setColor(color);
}

function code(text, language = "") {
	return `\`\`\`${language}\n${text}\n\`\`\``;
}

function button(customId, label, style = ButtonStyle.Secondary, options = {}) {
	const builder = new ButtonBuilder()
		.setCustomId(customId)
		.setStyle(style)
		.setDisabled(Boolean(options.disabled));

	if (label) builder.setLabel(label);
	if (options.emoji) builder.setEmoji(options.emoji);
	return builder;
}

function row(buttons) {
	return new ActionRowBuilder().addComponents(buttons);
}

function disableRows(rows) {
	for (const actionRow of rows) {
		for (const component of actionRow.components) {
			component.setDisabled(true);
		}
	}
	return rows;
}

async function denyIfNotUser(interaction, userId) {
	if (interaction.user.id === userId) return false;
	const content = await renderGuildThemeMessage(
		interaction.client?.db?.prisma,
		interaction.guildId,
		"gameNotYours",
		{},
		"This is not your game.",
	).catch(() => "This is not your game.");
	await interaction
		.reply({ content, ephemeral: true })
		.catch(() => {});
	return true;
}

function formatDuration(ms) {
	const seconds = Math.max(0, Math.round(ms / 1000));
	const minutes = Math.floor(seconds / 60);
	const remainder = seconds % 60;
	return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

function shuffle(values) {
	const result = [...values];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

function pick(values) {
	return values[Math.floor(Math.random() * values.length)];
}

function randomInt(max) {
	return Math.floor(Math.random() * max);
}

function chunk(values, size) {
	const chunks = [];
	for (let i = 0; i < values.length; i += size) {
		chunks.push(values.slice(i, i + size));
	}
	return chunks;
}

module.exports = {
	COLORS,
	button,
	chunk,
	code,
	denyIfNotUser,
	disableRows,
	embed,
	formatDuration,
	pick,
	randomInt,
	row,
	shuffle,
};
