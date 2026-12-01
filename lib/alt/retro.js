// Retrospective scans are paged into durable jobs so a large ban history never
// blocks the scheduler or silently stops at the first 100 bans.
const jobs = require("./jobs");
const detector = require("./detector");
const altConfig = require("./config");

function clamp(value, fallback, min, max) {
	const n = Number(value);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Process one durable retrospective page: scan a bounded batch of active bans,
 * enqueue the next cursor page, and enqueue a retry page for individual
 * failures. Never marks failed scans as successful.
 */
async function runRetroScan({ client, prisma, job }) {
	const guildId = job.payload?.guildId || job.guildId;
	if (!guildId) return { scans: 0, skipped: true };
	const cfg = await altConfig.getConfig(prisma, guildId);
	if (!cfg?.enabled || !cfg.retrospectiveEnabled) {
		return { scans: 0, skipped: true };
	}

	const depth = job.payload?.depth ?? cfg.retroDepth;
	const batchSize = clamp(
		job.payload?.batchSize ?? cfg.retroBatchSize,
		50,
		1,
		500,
	);
	const onlyUserIds = Array.isArray(job.payload?.onlyUserIds)
		? job.payload.onlyUserIds.map(String)
		: null;
	const cursorId = job.payload?.cursorId || null;

	const bans = await prisma.altBan.findMany({
		where: {
			guildId,
			active: true,
			...(onlyUserIds ? { userId: { in: onlyUserIds } } : {}),
		},
		orderBy: [{ bannedAt: "asc" }, { id: "asc" }],
		...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
		take: batchSize,
		select: { id: true, userId: true, bannedAt: true },
	});

	let scans = 0;
	let incomplete = 0;
	const failed = [];
	for (const ban of bans) {
		try {
			const result = await detector.detectForBan({
				client,
				prisma,
				guildId,
				bannedUserId: ban.userId,
				depth,
				config: cfg,
				notify: false,
				enforce: false,
				source: "retro",
			});
			scans++;
			if (result.incomplete) incomplete++;
		} catch (err) {
			failed.push({ userId: ban.userId, error: err.message });
			await prisma.altAuditLog
				.create({
					data: {
						guildId,
						action: "scan_failed",
						targetUserId: ban.userId,
						metadata: { source: "retro", error: err.message, jobId: job.id },
					},
				})
				.catch(() => {});
		}
	}

	if (failed.length) {
		const retry = await jobs.enqueue(prisma, {
			type: "retro_scan",
			dedupeKey: `retro_retry:${job.id}`,
			guildId,
			payload: {
				guildId,
				depth,
				batchSize,
				onlyUserIds: failed.map((row) => row.userId),
			},
		});
		if (!retry) {
			// A retry already exists for this job; do not lose the failure record.
			await prisma.altAuditLog
				.create({
					data: {
						guildId,
						action: "scan_retry_duplicate",
						metadata: { jobId: job.id, failed: failed.length },
					},
				})
				.catch(() => {});
		}
	}

	let nextQueued = false;
	if (!onlyUserIds && bans.length === batchSize) {
		const next = await jobs.enqueue(prisma, {
			type: "retro_scan",
			dedupeKey: `retro_next:${guildId}:${bans[bans.length - 1].id}`,
			guildId,
			payload: {
				guildId,
				depth,
				batchSize,
				cursorId: bans[bans.length - 1].id,
			},
		});
		nextQueued = Boolean(next);
	}

	await prisma.altAuditLog
		.create({
			data: {
				guildId,
				action: "retro_scan_page",
				metadata: {
					jobId: job.id,
					scans,
					incomplete,
					failed: failed.length,
					nextQueued,
				},
			},
		})
		.catch(() => {});

	return {
		scans,
		incomplete,
		failed: failed.length,
		nextQueued,
	};
}

module.exports = {
	runRetroScan,
};