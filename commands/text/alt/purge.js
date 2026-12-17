const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const altGuard = require("../../../lib/altGuard");
const relationshipEngine = require("../../../lib/alt/relationshipEngine");
const db = require("../../../db");

const IP_EVIDENCE = [
	"guild_ip",
	"global_ip",
	"subnet",
	"device_fp",
	"browser_fp",
	"soft_fp",
];

function idFrom(input) {
	return String(input || "").replace(/[^0-9]/g, "");
}

module.exports = {
	commandId: "67e04d73-c8a1-4e38-bed4-28f6673c61fb",
	name: "purge",
	parent: "alt",
	aliases: ["forget", "delete-data"],
	description: "Delete a user's stored global hashes, device digests, IP evidence, and observations.",
	usage: "alt purge <user> confirm",
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	dmUse: false,

	async execute(message, args) {
		const userId = idFrom(args[0]);
		if (!altGuard.isSnowflake(userId)) {
			return message.reply(
				buildMessage("Usage: `alt purge <user> confirm`.", 0xe05252),
			);
		}
		if ((args[1] || "").toLowerCase() !== "confirm") {
			return message.reply(
				buildMessage(
					`This deletes stored global hashes, device digests, IP associations, fingerprint evidence, observations, and account metadata for <@${userId}>. Review history is kept. Re-run with \`alt purge ${userId} confirm\` to proceed.`,
					0xfaa61a,
				),
			);
		}

		const prisma = db.prisma;
		const guildId = message.guildId;
		const relationships = await prisma.altRelationship.findMany({
			where: { OR: [{ userAId: userId }, { userBId: userId }] },
			select: { pairKey: true },
		});
		const pairKeys = [...new Set(relationships.map((row) => row.pairKey))];
		const [
			globalHashes,
			guildHashes,
			globalDevices,
			guildDevices,
			evidence,
			observations,
			account,
		] = await Promise.all([
			prisma.globalIpAssociation.deleteMany({ where: { userId } }),
			prisma.ipAssociation.deleteMany({ where: { guildId, userId } }),
			prisma.globalDeviceAssociation
				? prisma.globalDeviceAssociation.deleteMany({ where: { userId } })
				: Promise.resolve({ count: 0 }),
			prisma.deviceAssociation
				? prisma.deviceAssociation.deleteMany({ where: { guildId, userId } })
				: Promise.resolve({ count: 0 }),
			prisma.altEvidence.deleteMany({
				where: { pairKey: { in: pairKeys }, type: { in: IP_EVIDENCE } },
			}),
			prisma.altObservation.deleteMany({ where: { userId } }),
			prisma.altAccount.deleteMany({ where: { userId } }),
		]);
		for (const pairKey of pairKeys) {
			const [a, b] = pairKey.split(":");
			await relationshipEngine.recomputePair(prisma, a, b).catch(() => {});
		}
		await prisma.altAuditLog
			.create({
				data: {
					guildId,
					actorId: message.author.id,
					action: "purge_user",
					targetUserId: userId,
					metadata: {
						globalHashes: globalHashes.count,
						guildHashes: guildHashes.count,
						globalDevices: globalDevices.count,
						guildDevices: guildDevices.count,
						evidence: evidence.count,
						observations: observations.count,
						account: account.count,
					},
				},
			})
			.catch(() => {});

		return message.reply(
			buildMessage(
				[
					`Purged stored data for <@${userId}>.`,
					`Global hashes: ${globalHashes.count} - Guild hashes: ${guildHashes.count} - IP evidence: ${evidence.count} - Observations: ${observations.count}`,
				].join("\n"),
				0x57f287,
			),
		);
	},
};