// Handles the review buttons attached to alt-detection notifications.
const { Events, MessageFlags, PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../lib/v2Reply");
const altConfig = require("../lib/alt/config");
const { PUNITIVE, applyDetection } = require("../lib/alt/enforcer");

function hasFlag(permissions, flag) {
	return Boolean(permissions?.has?.(flag));
}

function canModerate(interaction) {
	const perms = interaction.memberPermissions;
	return (
		hasFlag(perms, PermissionsBitField.Flags.Administrator) ||
		hasFlag(perms, PermissionsBitField.Flags.ManageGuild) ||
		hasFlag(perms, PermissionsBitField.Flags.ModerateMembers)
	);
}

function canManage(interaction) {
	const perms = interaction.memberPermissions;
	return (
		hasFlag(perms, PermissionsBitField.Flags.Administrator) ||
		hasFlag(perms, PermissionsBitField.Flags.ManageGuild)
	);
}

async function audit(prisma, interaction, action, detection) {
	await prisma.altAuditLog
		.create({
			data: {
				guildId: interaction.guildId,
				actorId: interaction.user.id,
				action,
				targetUserId: detection.targetUserId,
				metadata: { detectionId: detection.id, source: "notification_button" },
			},
		})
		.catch(() => {});
}

async function deny(interaction, message) {
	return interaction
		.reply({ content: message, flags: MessageFlags.Ephemeral })
		.catch(() => {});
}

module.exports = {
	name: Events.InteractionCreate,
	description: "Handles alt-detection review buttons",

	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		if (!interaction.customId.startsWith("altdetect:")) return;
		if (!interaction.guildId) {
			return deny(interaction, "This action only works in a server.");
		}

		const [, action, detectionId] = interaction.customId.split(":");
		if (!action || !detectionId) return;
		const prisma = client.db.prisma;
		const detection = await prisma.altDetection
			.findFirst({
				where: { id: detectionId, guildId: interaction.guildId },
			})
			.catch(() => null);
		if (!detection) {
			return deny(interaction, "That detection no longer exists.");
		}

		if (!canModerate(interaction)) {
			return deny(
				interaction,
				"You need Moderate Members or Manage Server to handle detections.",
			);
		}
		if ((action === "exempt" || action === "enforce") && !canManage(interaction)) {
			return deny(interaction, "You need Manage Server for that action.");
		}
		if (detection.status === "actioning") {
			return deny(interaction, "This detection is already being actioned.");
		}
		if (detection.status === "actioned") {
			return deny(interaction, "This detection has already been actioned.");
		}
		if (
			["dismissed", "exempt"].includes(detection.status) &&
			action !== "review"
		) {
			return deny(interaction, "This detection is already closed.");
		}

		let outcome = "";
		let color = 0x57f287;
		try {
			if (action === "review" || action === "dismiss") {
				const status = action === "dismiss" ? "dismissed" : "reviewed";
				await prisma.altDetection.update({
					where: { id: detection.id },
					data: {
						status,
						reviewedBy: interaction.user.id,
						reviewedAt: new Date(),
					},
				});
				await audit(prisma, interaction, `detection_${status}`, detection);
				outcome = `Detection marked **${status}** by <@${interaction.user.id}>.`;
			} else if (action === "exempt") {
				await altConfig.getConfig(prisma, interaction.guildId);
				await prisma.altExemption.upsert({
					where: {
						guildId_targetType_targetId_scope: {
							guildId: interaction.guildId,
							targetType: "user",
							targetId: detection.targetUserId,
							scope: "all",
						},
					},
					create: {
						guildId: interaction.guildId,
						targetType: "user",
						targetId: detection.targetUserId,
						scope: "all",
						note: `Exempted from detection ${detection.id}`,
						createdBy: interaction.user.id,
					},
					update: {},
				});
				await prisma.altDetection.update({
					where: { id: detection.id },
					data: {
						status: "exempt",
						reviewedBy: interaction.user.id,
						reviewedAt: new Date(),
					},
				});
				altConfig.invalidate(interaction.guildId);
				await audit(prisma, interaction, "detection_exempt", detection);
				outcome = `<@${detection.targetUserId}> was exempted by <@${interaction.user.id}>.`;
			} else if (action === "enforce") {
				const cfg = await altConfig.getConfig(prisma, interaction.guildId);
				const rule = altConfig.ruleForConfidence(cfg.rules, detection.confidence);
				if (!rule || !PUNITIVE.has(rule.action)) {
					return deny(
						interaction,
						`No punitive rule matches ${detection.confidence}% confidence. Edit the rules in the dashboard first.`,
					);
				}
				const result = await applyDetection({
					client,
					prisma,
					guild: interaction.guild,
					detection,
					config: cfg,
					rule,
					manual: true,
					reviewerId: interaction.user.id,
				});
				if (!result.applied) {
					return deny(
						interaction,
						`Could not enforce: ${result.reason || "not permitted"}.`,
					);
				}
				outcome = `**${result.applied}** applied to <@${detection.targetUserId}> by <@${interaction.user.id}>.`;
				color = 0xed4245;
			} else {
				return;
			}
		} catch (err) {
			return deny(interaction, `Action failed: ${err.message}`);
		}

		const summary = [
			"## Alt detection handled",
			`**Account:** <@${detection.targetUserId}> (\`${detection.targetUserId}\`)`,
			`**Confidence:** ${detection.confidence}% (${detection.confidenceLabel}) - ${detection.hops} hop${detection.hops === 1 ? "" : "s"}`,
			`**Evidence:** ${(detection.types || []).join(", ") || "unknown"}`,
			detection.bannedUserId
				? `**Banned account:** <@${detection.bannedUserId}> (\`${detection.bannedUserId}\`)`
				: null,
			outcome,
		]
			.filter(Boolean)
			.join("\n");
		const payload = buildMessage(summary, color);
		await interaction
			.update({
				components: payload.components,
				flags: MessageFlags.IsComponentsV2,
				allowedMentions: { parse: [] },
			})
			.catch(() => {});
		await interaction
			.followUp({ content: outcome, flags: MessageFlags.Ephemeral })
			.catch(() => {});
	},
};