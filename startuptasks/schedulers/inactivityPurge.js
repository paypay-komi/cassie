// AI-assisted: scheduled member inactivity scans. Runs on shard 0 and
// dispatches each due guild to whichever shard owns it, so it works with any
// number of shards.
const { getLogger } = require("../../lib/logger");

const TICK_MS = 5 * 60 * 1000;
const STARTUP_DELAY_MS = 5000;

module.exports = {
	name: "inactivityPurge",
	description: "Runs scheduled inactivity scans and purges",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,
	running: false,

	async execute(client) {
		const log = getLogger("InactivityPurge");
		if (this.running) return;
		this.running = true;

		const tick = async () => {
			if (!this.running) return;
			try {
				await this.runDue(client);
			} catch (err) {
				log.error("Inactivity purge tick failed:", err);
			} finally {
				if (this.running) this.timer = setTimeout(tick, TICK_MS);
			}
		};

		this.timer = setTimeout(tick, STARTUP_DELAY_MS);
		log.info("Inactivity purge scheduler started");
	},

	async runDue(client) {
		const prisma = client.db?.prisma;
		if (!prisma) return;
		const due = await prisma.automodInactivityConfig.findMany({
			where: {
				enabled: true,
				autoPurgeEnabled: true,
				nextScanAt: { lte: new Date() },
				OR: [
					{ actionNotify: true },
					{ actionJail: true },
					{ actionKick: true },
					{ actionBan: true },
				],
			},
			select: { guildId: true },
		});
		for (const { guildId } of due) {
			if (!this.running) return;
			await this.runGuild(client, guildId);
		}
	},

	async runGuild(client, guildId) {
		const log = getLogger("InactivityPurge");
		try {
			let result = null;
			if (!client.shard) {
				result = await client.inactivity.runForGuild(client, guildId, {
					trigger: "auto",
				});
			} else {
				const results = await client.shard.broadcastEval(
					(c, ctx) =>
						c.inactivity
							? c.inactivity.runForGuild(c, ctx.guildId, { trigger: "auto" })
							: null,
					{ context: { guildId } },
				);
				result =
					(results || []).find((r) => r !== null && r !== undefined) ?? null;
			}

			if (result?.ok) {
				log.info(
					`Inactivity purge for ${guildId}: ${JSON.stringify(result.counts)}`,
				);
			} else if (result?.error && result.error !== "already_running") {
				log.warn(`Inactivity purge for ${guildId} skipped: ${result.error}`);
			}
		} catch (err) {
			log.error(`Inactivity purge for ${guildId} failed:`, err);
		}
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
