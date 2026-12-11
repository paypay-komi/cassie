// Drains durable join-time automod checks. Runs on shard 0 and dispatches each
// due row to the shard that owns the guild.
const { getLogger } = require("../../lib/logger");
const automodJoin = require("../../lib/automodJoin");

const TICK_MS = 30 * 1000;
const STARTUP_DELAY_MS = 10 * 1000;
const BATCH = 10;

async function dispatch(client, job) {
	if (!client.shard) return client.automodJoin.runCheck(client, job);
	const results = await client.shard.broadcastEval(
		(c, ctx) => {
			if (!c.guilds.cache.has(ctx.guildId)) return null;
			return c.automodJoin
				? c.automodJoin.runCheck(c, ctx.job)
				: { skipped: true, reason: "module_unavailable" };
		},
		{ context: { guildId: job.guildId, job } },
	);
	return (
		(results || []).find((result) => result !== null && result !== undefined) || {
			skipped: true,
			reason: "guild_unavailable",
		}
	);
}

module.exports = {
	name: "automodJoinChecks",
	description: "Runs delayed no-message automod checks",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,
	running: false,

	async execute(client) {
		const log = getLogger("AutomodJoinChecks");
		if (this.running) return;
		this.running = true;

		const tick = async () => {
			if (!this.running) return;
			try {
				await this.runDue(client);
			} catch (err) {
				log.error("join check tick failed:", err);
			} finally {
				if (this.running) this.timer = setTimeout(tick, TICK_MS);
			}
		};

		this.timer = setTimeout(tick, STARTUP_DELAY_MS);
		log.info("automod join check scheduler started");
	},

	async runDue(client) {
		const prisma = client.db?.prisma;
		if (!prisma) return { processed: 0 };
		const log = getLogger("AutomodJoinChecks");
		await automodJoin.reapStale(prisma);

		let processed = 0;
		const jobs = await automodJoin.claimDue(prisma, BATCH);
		for (const job of jobs) {
			if (!this.running) break;
			processed++;
			try {
				const result = await dispatch(client, job);
				if (result?.reason === "not_due") {
					await automodJoin.requeue(prisma, job.id);
				} else {
					await automodJoin.complete(prisma, job.id);
				}
			} catch (err) {
				log.warn(`join check ${job.id} failed: ${err.message}`);
				await automodJoin.fail(prisma, job, err);
			}
		}
		return { processed };
	},

	cleanUp() {
		this.running = false;
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
	},

	recheck(client) {
		this.cleanUp();
		this.execute(client);
	},
};
