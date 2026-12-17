// Records bans/unbans for the account-intelligence graph and queues the
// post-ban scan. Bans are recorded even when alt detection is disabled so the
// history is available if an admin enables it later.
//
// Live bans arrive via guildBanAdd. Discord's ban list is also synced so bans
// made while Cassie was offline (or before tracking) still appear on the
// dashboard and can seed relationship scans.
const jobs = require("./jobs");

async function recordBan(
	prisma,
	{
		guildId,
		userId,
		moderatorId = null,
		reason = null,
		source = "audit",
		metadata = null,
		bannedAt = null,
		// Re-syncing an existing active ban should not bump bannedAt.
		touchTimestamp = true,
	},
) {
	if (!guildId || !userId) return null;
	const at = bannedAt instanceof Date ? bannedAt : bannedAt ? new Date(bannedAt) : new Date();
	const existing = await prisma.altBan.findFirst({
		where: { guildId, userId, active: true },
		orderBy: { bannedAt: "desc" },
	});
	if (existing) {
		return prisma.altBan.update({
			where: { id: existing.id },
			data: {
				...(moderatorId != null ? { moderatorId } : {}),
				...(reason != null ? { reason } : {}),
				...(touchTimestamp ? { bannedAt: at } : {}),
				source,
				...(metadata != null ? { metadata } : {}),
			},
		});
	}
	return prisma.altBan.create({
		data: {
			guildId,
			userId,
			moderatorId,
			reason,
			bannedAt: at,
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

/**
 * Import Discord's current ban list into AltBan. Creates missing rows; does not
 * deactivate Cassie-only rows. Optionally queues ban_scan jobs for new imports.
 */
async function syncDiscordBans(
	prisma,
	guild,
	{ queueScans = false, depth = -1, config = null } = {},
) {
	if (!prisma || !guild?.id || typeof guild.bans?.fetch !== "function") {
		return { imported: 0, existing: 0, queued: 0, total: 0, error: "no_guild" };
	}

	let collection;
	try {
		collection = await guild.bans.fetch();
	} catch (err) {
		return {
			imported: 0,
			existing: 0,
			queued: 0,
			total: 0,
			error: err.message || "fetch_failed",
		};
	}

	let imported = 0;
	let existing = 0;
	let queued = 0;
	const shouldQueue =
		queueScans &&
		config?.enabled &&
		config.banChecksEnabled !== false;

	for (const ban of collection.values()) {
		const userId = ban.user?.id;
		if (!userId) continue;

		const before = await prisma.altBan.findFirst({
			where: { guildId: guild.id, userId, active: true },
			select: { id: true },
		});

		const row = await recordBan(prisma, {
			guildId: guild.id,
			userId,
			reason: ban.reason || null,
			source: "discord_sync",
			metadata: { syncedAt: new Date().toISOString() },
			touchTimestamp: !before,
		}).catch(() => null);

		if (!row) continue;
		if (before) {
			existing++;
			continue;
		}
		imported++;
		if (shouldQueue) {
			const job = await queueBanScan(prisma, {
				guildId: guild.id,
				userId,
				banId: row.id,
				depth: depth ?? config?.banTriggerDepth ?? -1,
				stamp: Date.now(),
			}).catch(() => null);
			if (job) queued++;
		}
	}

	return { imported, existing, queued, total: collection.size, error: null };
}

module.exports = {
	recordBan,
	recordUnban,
	queueBanScan,
	syncDiscordBans,
};
