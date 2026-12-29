// Applies a configured enforcement rule to a confirmed/high-confidence alt
// detection. Punitive actions only run when the guild opted in, the rule is
// not review-gated, and the evidence is strong enough for that rule.
const moderation = require("../moderation");
const altConfig = require("./config");
const { getLogger } = require("../logger");

const log = getLogger("AltEnforcer");
const PUNITIVE = new Set(["warn", "timeout", "kick", "ban"]);
const ACTIONABLE_STATUS = new Set(["pending", "notified", "reviewed"]);

/** Automatic-enforcement gate: opt-in, rule, indirect, weak-only, global-alone, exemptions. */
function canEnforce({ config, rule, detection, roleIds = [] }) {
	if (!config?.autoEnforceEnabled) return false;
	if (!rule || rule.enabled === false) return false;
	if (!PUNITIVE.has(rule.action)) return false;
	if (altConfig.reviewRequired(config, rule)) return false;
	if (
		detection.hops > 1 &&
		(!config.allowIndirectEnforcement || !rule.allowIndirect)
	) {
		return false;
	}

	const types = detection.types || [];
	const hasDirectEvidence = types.some((type) =>
		["guild_ip", "global_ip", "manual"].includes(type),
	);
	if (
		!hasDirectEvidence &&
		!config.allowWeakAlone &&
		!rule.allowWeakAlone
	) {
		return false;
	}
	if (!config.allowGlobalIpAlone && types.length === 1 && types[0] === "global_ip") {
		return false;
	}

	if (
		altConfig.isExempt(
			config,
			detection.targetUserId,
			roleIds,
			detection.confidenceLabel,
			detection,
		)
	) {
		return false;
	}
	return true;
}

// A moderator explicitly confirmed the detection. Manual confirmation bypasses
// the automatic-enforcement opt-in and review gate, but still respects the
// rule's action, weak-only guard, and exemptions.
function canEnforceManual({ config, rule, detection, roleIds = [] }) {
	if (!rule || rule.enabled === false) return false;
	if (!PUNITIVE.has(rule.action)) return false;
	if (
		altConfig.isExempt(
			config,
			detection.targetUserId,
			roleIds,
			detection.confidenceLabel,
			detection,
		)
	) {
		return false;
	}
	return true;
}

function renderReason(template, { detection, guild }) {
	const fallback = "Alt detection: account is linked to a banned account";
	return String(template || fallback)
		.replace(/\{confidence\}/g, String(detection.confidence))
		.replace(/\{bannedUserId\}/g, String(detection.bannedUserId || ""))
		.replace(/\{guild\}/g, String(guild?.name || ""));
}

function permissionReason({ guild, member, action, client }) {
	if (action === "warn") return null;
	const me =
		guild.members.me ||
		(client?.user?.id ? guild.members.cache.get(client.user.id) : null);
	if (!me) return "bot member is unavailable";
	if (action === "timeout" && member.moderatable === false) {
		return "bot cannot timeout this member (permissions or role hierarchy)";
	}
	if (action === "kick" && member.kickable === false) {
		return "bot cannot kick this member (permissions or role hierarchy)";
	}
	if (action === "ban" && member.bannable === false) {
		return "bot cannot ban this member (permissions or role hierarchy)";
	}
	return null;
}

async function releaseClaim(prisma, detection, previousStatus) {
	await prisma.altDetection
		.updateMany({
			where: { id: detection.id, status: "actioning" },
			data: { status: previousStatus },
		})
		.catch(() => {});
}

/**
 * Apply a punitive rule. Checks bot permissions/role hierarchy, atomically
 * claims the detection to prevent duplicate actions, and releases the claim on
 * failure. `manual` marks an explicit moderator confirmation.
 */
async function applyDetection({
	client,
	prisma,
	guild,
	detection,
	config,
	rule,
	manual = false,
	reviewerId = null,
}) {
	const member =
		guild.members.cache.get(detection.targetUserId) ||
		(await guild.members.fetch(detection.targetUserId).catch(() => null));
	if (!member) return { applied: null, reason: "member not found" };

	const roleIds = [...member.roles.cache.keys()];
	const allowed = manual
		? canEnforceManual({ config, rule, detection, roleIds })
		: canEnforce({ config, rule, detection, roleIds });
	if (!allowed) {
		return { applied: null, reason: "not permitted by config" };
	}

	const denial = permissionReason({
		guild,
		member,
		action: rule.action,
		client,
	});
	if (denial) return { applied: null, reason: denial };

	const current = await prisma.altDetection.findUnique({
		where: { id: detection.id },
		select: { status: true },
	});
	const previousStatus = current?.status || detection.status || "pending";
	if (!ACTIONABLE_STATUS.has(previousStatus)) {
		return {
			applied: null,
			reason:
				previousStatus === "actioning"
					? "action already in progress"
					: "detection is already resolved",
		};
	}

	// Atomic claim. A second worker/moderator cannot apply the same action.
	const claimed = await prisma.altDetection.updateMany({
		where: { id: detection.id, status: previousStatus },
		data: { status: "actioning" },
	});
	if (!claimed?.count) {
		return { applied: null, reason: "action already in progress" };
	}

	const reason = renderReason(rule.reason, { detection, guild });
	let applied = null;
	try {
		if (rule.action === "warn") {
			await moderation.createCase({
				prisma,
				guildId: guild.id,
				moderatorId: client?.user?.id || null,
				targetId: detection.targetUserId,
				type: "warn",
				reason,
			});
			applied = "warn";
		} else if (rule.action === "timeout") {
			const minutes = Number(rule.durationMinutes) || 60;
			await member.timeout(minutes * 60 * 1000, reason);
			applied = "timeout";
		} else if (rule.action === "kick") {
			await member.kick(reason);
			applied = "kick";
		} else if (rule.action === "ban") {
			await member.ban({ reason, deleteMessageSeconds: 60 * 60 * 24 * 7 });
			applied = "ban";
		}
	} catch (err) {
		log.warn?.(`${rule.action} failed for ${detection.targetUserId}: ${err.message}`);
		await releaseClaim(prisma, detection, previousStatus);
		return { applied: null, reason: err.message };
	}

	if (!applied) {
		await releaseClaim(prisma, detection, previousStatus);
		return { applied: null, reason: "unknown action" };
	}

	await prisma.altDetection
		.update({
			where: { id: detection.id },
			data: {
				status: "actioned",
				actionTaken: applied,
				actionReason: reason,
				reviewedBy: reviewerId || client?.user?.id || null,
				reviewedAt: new Date(),
			},
		})
		.catch((err) => log.warn?.(`detection update failed: ${err.message}`));
	await prisma.altAuditLog
		.create({
			data: {
				guildId: guild.id,
				actorId: reviewerId || client?.user?.id || null,
				action: `action_${applied}`,
				targetUserId: detection.targetUserId,
				metadata: { detectionId: detection.id, reason },
			},
		})
		.catch((err) => log.warn?.(`audit write failed: ${err.message}`));

	return { applied, reason };
}

module.exports = {
	PUNITIVE,
	ACTIONABLE_STATUS,
	canEnforce,
	canEnforceManual,
	renderReason,
	permissionReason,
	applyDetection,
};