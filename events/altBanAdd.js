const { AuditLogEvent } = require("discord.js");
const altConfig = require("../lib/alt/config");
const banTracker = require("../lib/alt/banTracker");
const relationshipEngine = require("../lib/alt/relationshipEngine");

module.exports = {
	name: "guildBanAdd",
	description: "Records bans for cross-server alt detection",

	async execute(client, guildBan) {
		const prisma = client?.db?.prisma;
		if (!prisma) return;
		const { guild } = guildBan;
		const user = guildBan.user;
		if (!guild || !user) return;

		let moderatorId = null;
		let reason = guildBan.reason || null;
		let auditEntryId = null;
		const audit = await guild
			.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 1 })
			.catch(() => null);
		const entry = audit?.entries?.first();
		if (
			entry &&
			entry.targetId === user.id &&
			Date.now() - entry.createdTimestamp < 15000
		) {
			moderatorId = entry.executor?.id || null;
			reason = entry.reason || reason;
			auditEntryId = entry.id || null;
		}

		// Always record the ban — even when alt detection / ban scanning is off —
		// so turning scanning on later still has seeds (plus Discord sync backfill).
		const ban = await banTracker
			.recordBan(prisma, {
				guildId: guild.id,
				userId: user.id,
				moderatorId,
				reason,
				source: "audit",
				metadata: auditEntryId ? { auditEntryId } : null,
			})
			.catch((err) => {
				console.warn?.(
					`[AltBanAdd] recordBan failed for ${user.id} in ${guild.id}: ${err.message}`,
				);
				return null;
			});
		if (!ban) return;

		await relationshipEngine
			.recordObservation(prisma, {
				userId: user.id,
				guildId: guild.id,
				type: "ban",
				source: "audit",
				metadata: { moderatorId, reason },
			})
			.catch(() => {});

		const cfg = await altConfig.getConfig(prisma, guild.id).catch(() => null);
		// Scans only run when detection + ban checks are on.
		if (
			cfg?.enabled &&
			cfg.banChecksEnabled &&
			cfg.checkExistingMembersOnBan !== false
		) {
			await banTracker
				.queueBanScan(prisma, {
					guildId: guild.id,
					userId: user.id,
					banId: ban.id,
					depth: cfg.banTriggerDepth,
					stamp: new Date(ban.bannedAt).getTime(),
				})
				.catch(() => {});
		}
	},
};
