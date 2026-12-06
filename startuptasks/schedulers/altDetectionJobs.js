// Drains the alt-detection job queue. Runs on shard 0 and keeps jobs durable
// across restarts via AltJob status/runAt.
const { getLogger } = require("../../lib/logger");
const jobs = require("../../lib/alt/jobs");
const detector = require("../../lib/alt/detector");
const relationshipEngine = require("../../lib/alt/relationshipEngine");
const retro = require("../../lib/alt/retro");

const TICK_MS = 15 * 1000;
const STARTUP_DELAY_MS = 15 * 1000;
const BATCH = 10;
const MAINTENANCE_INTERVAL_MS = 10 * 60 * 1000;
const STUCK_ACTION_MS = 15 * 60 * 1000;

async function resetStuckActions(prisma) {
	if (!prisma?.altDetection?.updateMany) return;
	await prisma.altDetection
		.updateMany({
			where: {
				status: "actioning",
				updatedAt: { lt: new Date(Date.now() - STUCK_ACTION_MS) },
			},
			data: { status: "pending" },
		})
		.catch(() => null);
}

async function dispatch(client, prisma, job) {
	switch (job.type) {
		case "ban_scan": {
			if (job.payload?.banId) {
				const ban = await prisma.altBan.findUnique({
					where: { id: job.payload.banId },
					select: { active: true },
				});
				if (!ban?.active) return { skipped: true };
			}
			return detector.detectForBan({
				client,
				prisma,
				guildId: job.payload?.guildId,
				bannedUserId: job.payload?.bannedUserId,
				depth: job.payload?.depth,
				source: "ban",
			});
		}
		case "relationship_recompute":
			return relationshipEngine.recomputePair(
				prisma,
				job.payload?.userAId,
				job.payload?.userBId,
			);
		case "retro_scan":
			return retro.runRetroScan({ client, prisma, job });
		default:
			throw new Error(`unknown alt job type: ${job.type}`);
	}
}

module.exports = {
	name: "altDetectionJobs",
	description: "Processes queued alt-detection scans",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,
	running: false,
	lastMaintenanceAt: 0,

	async execute(client) {
		if (this.running) return;
		this.running = true;
		const log = getLogger("AltDetectionJobs");

		const tick = async () => {
			if (!this.running) return;
			try {
				await this.runDue(client);
			} catch (err) {
				log.error("alt job tick failed:", err);
			} finally {
				if (this.running) this.timer = setTimeout(tick, TICK_MS);
			}
		};

		this.timer = setTimeout(tick, STARTUP_DELAY_MS);
		log.info("alt detection job scheduler started");
	},

	async runDue(client) {
		const prisma = client?.db?.prisma;
		if (!prisma) return { processed: 0 };
		const log = getLogger("AltDetectionJobs");
		await jobs.reapStale(prisma);

		if (Date.now() - this.lastMaintenanceAt >= MAINTENANCE_INTERVAL_MS) {
			this.lastMaintenanceAt = Date.now();
			await resetStuckActions(prisma);
		}

		let processed = 0;
		for (let i = 0; i < BATCH; i++) {
			if (!this.running && i > 0) break;
			const job = await jobs.claimNext(prisma);
			if (!job) break;
			processed++;
			try {
				await dispatch(client, prisma, job);
				await jobs.complete(prisma, job.id);
			} catch (err) {
				log.warn?.(`job ${job.id} (${job.type}) failed: ${err.message}`);
				await jobs.fail(prisma, job, err);
			}
		}
		return { processed };
	},
};
