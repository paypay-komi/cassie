// Records bans/unbans for the account-intelligence graph and queues the
// post-ban scan. Bans are recorded even when alt detection is disabled so the
// history is available if an admin enables it later.
const jobs = require("./jobs");

async function recordBan(
	prisma,
	{ guildId, userId, moderatorId = null, reason = null, source = "audit", metadata = null },
) {
	if (!guildId || !userId) return null;
	const now = new Date();
	const existing = await prisma.altBan.findFirst({
		where: { guildId, userId, active: true },
		orderBy: { bannedAt: "desc" },
	});
	if (existing) {
		return prisma.altBan.update({
			where: { id: existing.id },
			data: { moderatorId, reason, bannedAt: now, source, metadata },
		});
	}
	return prisma.altBan.create({
		data: {
			guildId,
			userId,
			moderatorId,
			reason,
			bannedAt: now,
			source,
			metadata,
		},
	});
}

async function recordUnban(prisma, { guildId, userId, metadata = null }) {
	if (!guildId || !userId) return null;
	const now = new Date();
	const existing = await prisma.altBan.findFirst({
		where: { guildId, userId, active: true },
		orderBy: { bannedAt: "desc" },
	});
	if (!existing) return null;
	return prisma.altBan.update({
		where: { id: existing.id },
		data: { active: false, unbannedAt: now, metadata },
	});
}

async function queueBanScan(prisma, { guildId, userId, banId, depth = -1, stamp = Date.now() }) {
	if (!guildId || !userId || !banId) return null;
	return jobs.enqueue(prisma, {
		type: "ban_scan",
		dedupeKey: `ban_scan:${banId}:${stamp}`,
		guildId,
		payload: { guildId, bannedUserId: userId, banId, depth },
	});
}

module.exports = {
	recordBan,
	recordUnban,
	queueBanScan,
};
