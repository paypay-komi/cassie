const { Events, MessageFlags } = require("discord.js");
const { respondRing } = require("../lib/fun/social");
const { castSmashVote } = require("../lib/fun/text");
const clubs = require("../lib/fun/clubs");

function quiet(interaction, content) {
	return interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
}

module.exports = {
	name: Events.InteractionCreate,
	description: "buttons for fun rings, smash votes, and club requests",

	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		const customId = interaction.customId || "";
		if (!customId.startsWith("fun:")) return;

		const db = require("../db");
		const prisma = db.prisma;
		const parts = customId.split(":");

		if (parts[1] === "ring") {
			const record = await prisma.funLifePartner.findUnique({ where: { id: parts[3] } });
			const result = respondRing(record, interaction.user.id, parts[2] === "yes");
			if (result.error) return quiet(interaction, result.message);
			await prisma.funLifePartner.update({
				where: { id: record.id },
				data: { status: result.record.status, bondedAt: result.record.bondedAt || null },
			});
			return interaction.update({ content: result.message, components: [] }).catch(() => quiet(interaction, result.message));
		}

		if (parts[1] === "smash") {
			const choice = parts[2] === "s" ? "smash" : parts[2] === "p" ? "pass" : null;
			const guildId = parts[3];
			const targetId = parts[4];
			if (!choice || !guildId || !targetId) return quiet(interaction, "That button got lost in the burrow.");
			const tally = await prisma.funSmashTally.upsert({
				where: { guildId_userId: { guildId, userId: targetId } },
				create: { guildId, userId: targetId },
				update: {},
			});
			const existing = await prisma.funSmashVote.findUnique({
				where: { guildId_targetId_voterId: { guildId, targetId, voterId: interaction.user.id } },
			});
			const result = castSmashVote(existing?.choice, choice, tally);
			if (result.error) return quiet(interaction, result.message);
			await prisma.funSmashVote.upsert({
				where: { guildId_targetId_voterId: { guildId, targetId, voterId: interaction.user.id } },
				create: { guildId, targetId, voterId: interaction.user.id, choice },
				update: { choice },
			});
			await prisma.funSmashTally.update({
				where: { id: tally.id },
				data: { smash: result.tally.smash, pass: result.tally.pass },
			});
			return quiet(interaction, result.message);
		}

		if (parts[1] === "club") {
			const request = await prisma.funClubRequest.findUnique({ where: { id: parts[3] } });
			if (!request) return quiet(interaction, "That request hopped away.");
			const actor = await prisma.funClubMember.findUnique({
				where: { guildId_userId: { guildId: request.guildId, userId: interaction.user.id } },
			});
			if (actor?.clubId !== request.clubId) return quiet(interaction, "Only that club's keeper or an officer can answer.");
			const targetMember = await prisma.funClubMember.findUnique({
				where: { guildId_userId: { guildId: request.guildId, userId: request.userId } },
			});
			const accept = parts[2] === "yes";
			const result = accept
				? clubs.acceptRequest({ actor, request, targetInClub: Boolean(targetMember) })
				: clubs.denyRequest({ actor, request });
			if (result.error) return quiet(interaction, result.message);
			await prisma.funClubRequest.update({ where: { id: request.id }, data: { status: result.request.status } });
			if (accept) {
				await prisma.funClubMember.create({
					data: { clubId: request.clubId, guildId: request.guildId, userId: request.userId, rank: "member" },
				});
				await prisma.funClubLog.create({ data: { clubId: request.clubId, text: result.log } });
			}
			return quiet(interaction, result.message);
		}

		return quiet(interaction, "That button doesn't lead anywhere.");
	},
};
