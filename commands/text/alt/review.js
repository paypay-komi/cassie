const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const altConfig = require("../../../lib/alt/config");
const { PUNITIVE, applyDetection } = require("../../../lib/alt/enforcer");
const db = require("../../../db");

function canManage(message) {
	return Boolean(
		message.member?.permissionsIn(message.channel).has(PermissionsBitField.Flags.ManageGuild),
	);
}

async function audit(prisma, message, action, detection) {
	await prisma.altAuditLog
		.create({
			data: {
				guildId: message.guildId,
				actorId: message.author.id,
				action,
				targetUserId: detection.targetUserId,
				metadata: { detectionId: detection.id },
			},
		})
		.catch(() => {});
}

module.exports = {
	commandId: "f76613a5-760a-4bb0-a093-82be691d3c5a",
	name: "review",
	parent: "alt",
	aliases: ["resolve"],
	description: "Review, dismiss, exempt, or enforce an alt detection.",
	usage: "alt review <detectionId> [dismiss|exempt|enforce]",
	requiredUserPermissions: [PermissionsBitField.Flags.ModerateMembers],
	dmUse: false,

	async execute(message, args) {
		const prisma = db.prisma;
		const detectionId = (args[0] || "").trim();
		const action = (args[1] || "reviewed").toLowerCase();
		if (!detectionId) {
			return message.reply(
				buildMessage(
					"Usage: `alt review <detectionId> [dismiss|exempt|enforce]`. Get IDs from `alt flags`.",
					0xe05252,
				),
			);
		}

		const detection = await prisma.altDetection.findFirst({
			where: { id: detectionId, guildId: message.guildId },
		});
		if (!detection) {
			return message.reply(
				buildMessage("That detection was not found in this server.", 0xe05252),
			);
		}
		if (detection.status === "actioning") {
			return message.reply(
				buildMessage("That detection is already being actioned.", 0xe05252),
			);
		}
		if (detection.status === "actioned") {
			return message.reply(
				buildMessage("That detection has already been actioned.", 0xe05252),
			);
		}

		if (action === "dismiss" || action === "dismissed") {
			await prisma.altDetection.update({
				where: { id: detection.id },
				data: {
					status: "dismissed",
					reviewedBy: message.author.id,
					reviewedAt: new Date(),
				},
			});
			await audit(prisma, message, "detection_dismissed", detection);
			return message.reply(
				buildMessage(`Detection \`${detection.id}\` dismissed.`, 0x57f287),
			);
		}

		if (action === "exempt") {
			if (!canManage(message)) {
				return message.reply(
					buildMessage("You need Manage Server to add exemptions.", 0xe05252),
				);
			}
			await altConfig.getConfig(prisma, message.guildId);
			await prisma.altExemption.upsert({
				where: {
					guildId_targetType_targetId_scope: {
						guildId: message.guildId,
						targetType: "user",
						targetId: detection.targetUserId,
						scope: "all",
					},
				},
				create: {
					guildId: message.guildId,
					targetType: "user",
					targetId: detection.targetUserId,
					scope: "all",
					note: `Exempted from detection ${detection.id}`,
					createdBy: message.author.id,
				},
				update: {},
			});
			await prisma.altDetection.update({
				where: { id: detection.id },
				data: {
					status: "exempt",
					reviewedBy: message.author.id,
					reviewedAt: new Date(),
				},
			});
			altConfig.invalidate(message.guildId);
			await audit(prisma, message, "detection_exempt", detection);
			return message.reply(
				buildMessage(
					`Detection \`${detection.id}\` exempted. <@${detection.targetUserId}> will be skipped.`,
					0x57f287,
				),
			);
		}

		if (action === "enforce" || action === "apply") {
			if (!canManage(message)) {
				return message.reply(
					buildMessage("You need Manage Server to enforce a detection.", 0xe05252),
				);
			}
			const cfg = await altConfig.getConfig(prisma, message.guildId);
			const rule = altConfig.ruleForConfidence(cfg.rules, detection.confidence);
			if (!rule || !PUNITIVE.has(rule.action)) {
				return message.reply(
					buildMessage(
						`No punitive rule matches ${detection.confidence}% confidence. Edit the confidence rules in the dashboard first.`,
						0xe05252,
					),
				);
			}
			const result = await applyDetection({
				client: message.client,
				prisma,
				guild: message.guild,
				detection,
				config: cfg,
				rule,
				manual: true,
				reviewerId: message.author.id,
			});
			if (!result.applied) {
				return message.reply(
					buildMessage(
						`Could not enforce: ${result.reason || "not permitted"}.`,
						0xe05252,
					),
				);
			}
			return message.reply(
				buildMessage(
					`Detection \`${detection.id}\` actioned: **${result.applied}** on <@${detection.targetUserId}>.`,
					0x57f287,
				),
			);
		}

		if (action === "reviewed" || action === "review" || action === "ok") {
			await prisma.altDetection.update({
				where: { id: detection.id },
				data: {
					status: "reviewed",
					reviewedBy: message.author.id,
					reviewedAt: new Date(),
				},
			});
			await audit(prisma, message, "detection_reviewed", detection);
			return message.reply(
				buildMessage(`Detection \`${detection.id}\` marked reviewed.`, 0x57f287),
			);
		}

		return message.reply(
			buildMessage(
				"Unknown action. Use `dismiss`, `exempt`, `enforce`, or omit it to mark reviewed.",
				0xe05252,
			),
		);
	},
};