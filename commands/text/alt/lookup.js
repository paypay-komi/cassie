const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const altGuard = require("../../../lib/altGuard");
const altConfig = require("../../../lib/alt/config");
const relationshipEngine = require("../../../lib/alt/relationshipEngine");
const db = require("../../../db");

function idFrom(input) {
	return String(input || "").replace(/[^0-9]/g, "");
}

function fmt(value) {
	if (!value) return "-";
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? "-" : `<t:${Math.floor(date.getTime() / 1000)}:R>`;
}

module.exports = {
	commandId: "7851813d-a81d-4fee-afcc-fe3b12de60a9",
	name: "lookup",
	parent: "alt",
	aliases: ["whois", "check"],
	description: "Look up a user's linked accounts, bans, and detections.",
	usage: "alt lookup <user>",
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	dmUse: false,

	async execute(message, args) {
		const userId = idFrom(args[0]);
		if (!altGuard.isSnowflake(userId)) {
			return message.reply(
				buildMessage("Usage: `alt lookup <user>`. Mention a user or provide their ID.", 0xe05252),
			);
		}

		const prisma = db.prisma;
		const guildId = message.guildId;
		const cfg = await altConfig.getConfig(prisma, guildId);
		const pairFilter = { OR: [{ userAId: userId }, { userBId: userId }] };
		const allowGlobalIp = Boolean(
			cfg.enabled && cfg.globalIpMatchingEnabled && cfg.useGlobalIpForConfidence,
		);
		const [account, rawRelationships, bans, detections, observations] = await Promise.all([
			prisma.altAccount.findUnique({ where: { userId } }),
			prisma.altRelationship.findMany({
				where: pairFilter,
				orderBy: { confidence: "desc" },
				take: 8,
			}),
			prisma.altBan.findMany({
				where: { guildId, userId },
				orderBy: { bannedAt: "desc" },
				take: 5,
			}),
			prisma.altDetection.findMany({
				where: {
					guildId,
					OR: [{ targetUserId: userId }, { bannedUserId: userId }],
				},
				orderBy: { createdAt: "desc" },
				take: 5,
			}),
			prisma.altObservation.findMany({
				where: { userId, guildId },
				orderBy: { observedAt: "desc" },
				take: 5,
			}),
		]);
		const relationships = rawRelationships
			.map((rel) =>
				relationshipEngine.effectiveRelationship(rel, cfg, { allowGlobalIp }),
			)
			.filter(Boolean);

		await prisma.altAuditLog
			.create({
				data: {
					guildId,
					actorId: message.author.id,
					action: "lookup",
					targetUserId: userId,
					metadata: { global: allowGlobalIp },
				},
			})
			.catch(() => {});

		const lines = [`## Alt lookup: <@${userId}>`, `\`${userId}\``];
		if (!allowGlobalIp) {
			lines.push("_Global IP matching is off; global-IP evidence is excluded from this view._");
		}
		if (account) {
			lines.push(
				`First seen ${fmt(account.firstSeenAt)} - Last seen ${fmt(account.lastSeenAt)} - Observations: ${account.observationCount}`,
			);
		} else {
			lines.push("No account metadata yet.");
		}

		lines.push("", "**Linked accounts**");
		if (relationships.length) {
			for (const rel of relationships) {
				const other = String(rel.userAId) === String(userId) ? rel.userBId : rel.userAId;
				const types = (rel.types || []).join(", ") || "unknown";
				lines.push(
					`<@${other}> - ${rel.confidence}% - ${types} - ${fmt(rel.lastSeenAt)}`,
				);
			}
		} else {
			lines.push("None.");
		}

		lines.push("", "**Bans in this server**");
		if (bans.length) {
			for (const ban of bans) {
				lines.push(
					`${ban.active ? "Active" : "Inactive"} - ${fmt(ban.bannedAt)}${ban.reason ? ` - ${ban.reason}` : ""}`,
				);
			}
		} else {
			lines.push("None.");
		}

		lines.push("", "**Detections in this server**");
		if (detections.length) {
			for (const detection of detections) {
				lines.push(
					`${detection.status} - ${detection.confidence}% ${detection.confidenceLabel} - ${detection.hops} hop${detection.hops === 1 ? "" : "s"} - \`${detection.id}\``,
				);
			}
		} else {
			lines.push("None.");
		}

		lines.push("", "**Observations in this server**");
		if (observations.length) {
			for (const observation of observations) {
				lines.push(`${observation.type} - ${fmt(observation.observedAt)}`);
			}
		} else {
			lines.push("None.");
		}

		return message.reply(buildMessage(lines.join("\n"), 0x5865f2));
	},
};