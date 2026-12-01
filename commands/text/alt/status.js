const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const altConfig = require("../../../lib/alt/config");
const db = require("../../../db");

function yes(value) {
	return value ? "on" : "off";
}

module.exports = {
	commandId: "b84aa084-8c1a-407d-8a5c-0e26ff654e41",
	name: "status",
	parent: "alt",
	aliases: ["info"],
	description: "Show alt detection configuration and queue counts.",
	usage: "alt status",
	requiredUserPermissions: [PermissionsBitField.Flags.ModerateMembers],
	dmUse: false,

	async execute(message) {
		const prisma = db.prisma;
		const guildId = message.guildId;
		const cfg = await altConfig.getConfig(prisma, guildId);
		const [pending, activeBans, exemptions, total] = await Promise.all([
			prisma.altDetection.count({
				where: { guildId, status: { in: ["pending", "notified"] } },
			}),
			prisma.altBan.count({ where: { guildId, active: true } }),
			prisma.altExemption.count({ where: { guildId } }),
			prisma.altDetection.count({ where: { guildId } }),
		]);

		const weights = [
			`guild IP ${cfg.guildIpWeight}`,
			`global IP ${cfg.globalIpWeight}`,
			`subnet ${cfg.subnetWeight}`,
			`shared server ${cfg.sharedServerWeight}`,
			`join timing ${cfg.joinTimingWeight}`,
			`ban pattern ${cfg.banPatternWeight}`,
		].join(", ");
		const rules = (cfg.rules || [])
			.map(
				(rule) =>
					`${rule.minConfidence}-${rule.maxConfidence}: ${rule.action}${rule.requireReview ? " (review)" : ""}`,
			)
			.join("\n");

		const lines = [
			"## Alt detection status",
			`Master switch: ${yes(cfg.enabled)} - Global IP matching: ${yes(cfg.globalIpMatchingEnabled)}`,
			`Auto-enforce: ${yes(cfg.autoEnforceEnabled)} - Review required by default: ${yes(cfg.requireReview)}`,
			`Ban scans: ${yes(cfg.banChecksEnabled)} - Existing members: ${yes(cfg.checkExistingMembersOnBan)} - Retro scans: ${yes(cfg.retrospectiveEnabled)}`,
			`Minimum confidence: ${cfg.minConfidence} - Indirect min: ${cfg.indirectMinConfidence} - Max hops: ${cfg.maxPathHops === -1 ? "unlimited" : cfg.maxPathHops} - Trigger depth: ${cfg.banTriggerDepth}`,
			`Signals: guild IP ${yes(cfg.guildIpEnabled)} - global IP ${yes(cfg.globalIpEnabled)} - subnet ${yes(cfg.subnetEnabled)} - shared ${yes(cfg.sharedServerEnabled)} - join ${yes(cfg.joinTimingEnabled)} - bans ${yes(cfg.banPatternEnabled)}`,
			`Weak-only auto-enforce: ${yes(cfg.allowWeakAlone)} - Indirect enforcement: ${yes(cfg.allowIndirectEnforcement)}`,
			`Weights: ${weights}`,
			`Retention: detections ${cfg.detectionRetentionDays} days, global hashes ${cfg.globalHashRetentionDays} days`,
			`Pending review: ${pending} - Active bans tracked: ${activeBans} - Exemptions: ${exemptions} - All detections: ${total}`,
			"",
			"**Rules**",
			rules || "No rules configured.",
			"",
			"`alt flags` - review queue - `alt lookup <user>` - account intelligence",
		];
		return message.reply(buildMessage(lines.join("\n"), 0x5865f2));
	},
};