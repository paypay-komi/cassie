const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js");
const { pickWinners, renderGiveawayText } = require("./giveaways");
const { buildPanel } = require("./v2Reply");

function joinRow(id, count, disabled = false) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`gw:join:${id}`)
			.setLabel(`Join (${count})`)
			.setStyle(ButtonStyle.Success)
			.setDisabled(disabled),
	);
}

function payloadFor(row, entryCount) {
	const winners = row.winnerIds ? row.winnerIds.split(",").filter(Boolean) : [];
	return buildPanel(renderGiveawayText(row, entryCount), [
		joinRow(row.id, entryCount, Boolean(row.ended || row.cancelled)),
	], { users: winners });
}

async function refreshMessage(client, row, entryCount) {
	const channel = await client.channels.fetch(row.channelId).catch(() => null);
	if (!channel?.isTextBased?.()) return null;
	if (!row.messageId) return channel;
	const message = await channel.messages.fetch(row.messageId).catch(() => null);
	if (message) await message.edit(payloadFor(row, entryCount)).catch(() => {});
	return channel;
}

async function settle(client, id) {
	const prisma = client.db.prisma;
	const row = await prisma.giveaway.findUnique({
		where: { id },
		include: { entries: true },
	});
	if (!row || row.ended) return false;
	const channel = await client.channels.fetch(row.channelId).catch(() => null);
	if (!channel?.isTextBased?.()) return false;

	const winners = row.cancelled
		? []
		: pickWinners(row.entries.map((entry) => entry.userId), row.winnerCount);
	const claimed = await prisma.giveaway.updateMany({
		where: { id, ended: false },
		data: { ended: true, winnerIds: winners.join(",") },
	});
	if (claimed.count !== 1) return false;

	const next = { ...row, ended: true, winnerIds: winners.join(",") };
	await refreshMessage(client, next, row.entries.length);
	if (row.cancelled) return true;
	const text = winners.length
		? `🎉 ${winners.map((userId) => `<@${userId}>`).join(", ")} won **${row.prize}**.`
		: `The giveaway for **${row.prize}** ended with no entries.`;
	await channel.send({
		content: text,
		allowedMentions: { users: winners, parse: [] },
	}).catch(() => {});
	return true;
}

async function handleJoin(client, interaction) {
	const id = interaction.customId.split(":").slice(2).join(":");
	const prisma = client.db.prisma;
	const row = await prisma.giveaway.findUnique({
		where: { id },
		include: { entries: true },
	});
	if (!row || row.guildId !== interaction.guildId) {
		return interaction.reply({
			content: "That giveaway is gone.",
			flags: MessageFlags.Ephemeral,
		}).catch(() => {});
	}
	if (row.ended || row.cancelled) {
		return interaction.reply({
			content: "That giveaway is already over.",
			flags: MessageFlags.Ephemeral,
		}).catch(() => {});
	}
	const member = interaction.member;
	if (row.requiredRoleId && !member?.roles?.cache?.has(row.requiredRoleId)) {
		return interaction.reply({
			content: "You need the required role to enter.",
			flags: MessageFlags.Ephemeral,
		}).catch(() => {});
	}

	const already = row.entries.some((entry) => entry.userId === interaction.user.id);
	if (already) {
		await prisma.giveawayEntry.deleteMany({
			where: { giveawayId: id, userId: interaction.user.id },
		});
	} else {
		await prisma.giveawayEntry.upsert({
			where: { giveawayId_userId: { giveawayId: id, userId: interaction.user.id } },
			create: { giveawayId: id, userId: interaction.user.id },
			update: {},
		});
	}
	const count = await prisma.giveawayEntry.count({ where: { giveawayId: id } });
	return interaction.update(payloadFor(row, count)).catch(() => {});
}

async function findGiveaway(prisma, guildId, token) {
	if (!token) return null;
	return prisma.giveaway.findFirst({
		where: { guildId, OR: [{ id: token }, { messageId: token }] },
		include: { entries: true },
	});
}

module.exports = { joinRow, payloadFor, refreshMessage, settle, handleJoin, findGiveaway };
