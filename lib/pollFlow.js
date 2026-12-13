const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js");
const { applyVote, tally, renderPollText } = require("./polls");
const { buildPanel } = require("./v2Reply");

function choiceRows(pollId, choices, disabled = false) {
	const rows = [];
	for (let i = 0; i < choices.length; i += 5) {
		const row = new ActionRowBuilder();
		for (const choice of choices.slice(i, i + 5)) {
			row.addComponents(
				new ButtonBuilder()
					.setCustomId(`poll:${pollId}:${choice.position}`)
					.setLabel(choice.label.slice(0, 80))
					.setStyle(ButtonStyle.Primary)
					.setDisabled(disabled),
			);
		}
		rows.push(row);
	}
	return rows;
}

function payloadFor(poll, choices) {
	return buildPanel(renderPollText(poll, choices), choiceRows(poll.id, choices, poll.closed));
}

async function editPollMessage(client, poll, choices) {
	const channel = await client.channels.fetch(poll.channelId).catch(() => null);
	if (!channel?.isTextBased?.() || !poll.messageId) return;
	const message = await channel.messages.fetch(poll.messageId).catch(() => null);
	if (message) await message.edit(payloadFor(poll, choices)).catch(() => {});
}

function withCounts(poll) {
	const tallied = tally(
		poll.choices,
		poll.ballots.map((ballot) => ({ userId: ballot.userId, optionId: ballot.choiceId })),
	);
	return tallied.sort((a, b) => a.position - b.position);
}

async function closePoll(client, id) {
	const prisma = client.db.prisma;
	const poll = await prisma.poll.findUnique({
		where: { id },
		include: { choices: true, ballots: true },
	});
	if (!poll || poll.closed) return false;
	const channel = await client.channels.fetch(poll.channelId).catch(() => null);
	if (!channel) return false;
	const claimed = await prisma.poll.updateMany({
		where: { id, closed: false },
		data: { closed: true },
	});
	if (claimed.count !== 1) return false;
	await editPollMessage(client, { ...poll, closed: true }, withCounts(poll));
	return true;
}

async function handleVote(client, interaction) {
	const [, pollId, posRaw] = interaction.customId.split(":");
	const position = Number(posRaw);
	const prisma = client.db.prisma;
	const poll = await prisma.poll.findUnique({
		where: { id: pollId },
		include: { choices: true, ballots: true },
	});
	if (!poll || poll.guildId !== interaction.guildId) {
		return interaction.reply({ content: "That poll is gone.", flags: MessageFlags.Ephemeral }).catch(() => {});
	}
	if (poll.closed || (poll.endsAt && new Date(poll.endsAt).getTime() <= Date.now())) {
		if (!poll.closed) await closePoll(client, poll.id);
		return interaction.reply({ content: "That poll is closed.", flags: MessageFlags.Ephemeral }).catch(() => {});
	}
	const choice = poll.choices.find((item) => item.position === position);
	if (!choice) {
		return interaction.reply({ content: "That option is gone.", flags: MessageFlags.Ephemeral }).catch(() => {});
	}

	const current = poll.ballots.map((ballot) => ({
		userId: ballot.userId,
		optionId: ballot.choiceId,
	}));
	const next = applyVote(current, {
		userId: interaction.user.id,
		optionId: choice.id,
		multi: poll.multi,
	});
	const mine = next.filter((vote) => vote.userId === interaction.user.id);
	await prisma.$transaction([
		prisma.pollBallot.deleteMany({ where: { pollId: poll.id, userId: interaction.user.id } }),
		...mine.map((vote) => prisma.pollBallot.create({
			data: { pollId: poll.id, userId: interaction.user.id, choiceId: vote.optionId },
		})),
	]);
	const fresh = await prisma.poll.findUnique({
		where: { id: poll.id },
		include: { choices: true, ballots: true },
	});
	return interaction.update(payloadFor(fresh, withCounts(fresh))).catch(() => {});
}

module.exports = { choiceRows, payloadFor, closePoll, handleVote, withCounts };
