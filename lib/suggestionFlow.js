const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionsBitField } = require("discord.js");
const { counts, nextVote, renderSuggestion } = require("./suggestions");
const { buildPanel } = require("./v2Reply");

function rows(id) {
	return [
		new ActionRowBuilder().addComponents(
			new ButtonBuilder().setCustomId(`sug:up:${id}`).setLabel("Up").setStyle(ButtonStyle.Success),
			new ButtonBuilder().setCustomId(`sug:down:${id}`).setLabel("Down").setStyle(ButtonStyle.Secondary),
		),
		new ActionRowBuilder().addComponents(
			new ButtonBuilder().setCustomId(`sug:accept:${id}`).setLabel("Accept").setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId(`sug:deny:${id}`).setLabel("Deny").setStyle(ButtonStyle.Danger),
		),
	];
}

async function paint(interaction, suggestion, votes) {
	const payload = buildPanel(renderSuggestion(suggestion, counts(votes)), rows(suggestion.id));
	if (interaction.deferred || interaction.replied) {
		return interaction.message.edit(payload).catch(() => {});
	}
	return interaction.update(payload).catch(() => {});
}

async function handleButton(client, interaction) {
	const [, action, id] = interaction.customId.split(":");
	const prisma = client.db.prisma;
	const suggestion = await prisma.suggestion.findUnique({
		where: { id },
		include: { votes: true },
	});
	if (!suggestion || suggestion.guildId !== interaction.guildId) {
		return interaction.reply({ content: "That suggestion is gone.", flags: MessageFlags.Ephemeral }).catch(() => {});
	}

	if (action === "accept" || action === "deny") {
		const member = interaction.member;
		if (!member?.permissions?.has(PermissionsBitField.Flags.ManageMessages)) {
			return interaction.reply({
				content: "You need Manage Messages to decide a suggestion.",
				flags: MessageFlags.Ephemeral,
			}).catch(() => {});
		}
		const status = action === "accept" ? "accepted" : "denied";
		const updated = await prisma.suggestion.update({
			where: { id },
			data: { status },
			include: { votes: true },
		});
		return paint(interaction, updated, updated.votes);
	}

	const incoming = action === "down" ? -1 : 1;
	const mine = suggestion.votes.find((vote) => vote.userId === interaction.user.id);
	const value = nextVote(mine?.value, incoming);
	if (value == null) {
		await prisma.suggestionVote.deleteMany({
			where: { suggestionId: id, userId: interaction.user.id },
		});
	} else if (mine) {
		await prisma.suggestionVote.update({
			where: { suggestionId_userId: { suggestionId: id, userId: interaction.user.id } },
			data: { value },
		});
	} else {
		await prisma.suggestionVote.create({
			data: { suggestionId: id, userId: interaction.user.id, value },
		});
	}
	const fresh = await prisma.suggestion.findUnique({
		where: { id },
		include: { votes: true },
	});
	return paint(interaction, fresh, fresh.votes);
}

module.exports = { rows, handleButton };
