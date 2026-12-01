// Future-join scans. When a guild disables "check existing members on ban",
// ban-time scans do not create detections. Instead, each new member is checked
// against the guild's active bans through the same relationship graph.
const detector = require("./detector");

/**
 * Check one new member against the guild's active bans. Only runs when the
 * guild has opted into future-join scanning instead of existing-member scans.
 */
async function scanMember({ client, prisma, guildId, userId, config }) {
	if (!config?.enabled || !config.banChecksEnabled) {
		return { scans: 0, skipped: true };
	}
	if (config.checkExistingMembersOnBan !== false) {
		return { scans: 0, skipped: true };
	}

	const limit = Math.max(1, Number(config.maxAccountsPerInvestigation) || 25);
	const bans = await prisma.altBan.findMany({
		where: { guildId, active: true },
		orderBy: { bannedAt: "desc" },
		take: limit + 1,
		select: { userId: true },
	});
	if (!bans.length) return { scans: 0 };

	let scans = 0;
	let failed = 0;
	for (const ban of bans.slice(0, limit)) {
		try {
			await detector.detectForBan({
				client,
				prisma,
				guildId,
				bannedUserId: ban.userId,
				depth: config.banTriggerDepth,
				config,
				source: "join",
				onlyUserIds: [userId],
			});
			scans++;
		} catch (err) {
			failed++;
			await prisma.altAuditLog
				.create({
					data: {
						guildId,
						action: "join_scan_failed",
						targetUserId: userId,
						metadata: { bannedUserId: ban.userId, error: err.message },
					},
				})
				.catch(() => {});
		}
	}

	if (bans.length > limit) {
		await prisma.altAuditLog
			.create({
				data: {
					guildId,
					action: "join_scan_incomplete",
					targetUserId: userId,
					metadata: { limit, atLeastActiveBans: limit + 1 },
				},
			})
			.catch(() => {});
	}

	return { scans, failed, incomplete: bans.length > limit };
}

module.exports = { scanMember };