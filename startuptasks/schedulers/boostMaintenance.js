const { getLogger } = require("../../lib/logger");
const { reconcileGuild, sweepGuild } = require("../../lib/boost");

module.exports = {
	name: "boostMaintenance",
	description: "Reconcile boost state and maintain streaks",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	timer: null,
	initialTimer: null,
	running: false,

	async execute(client) {
		if (this.running) return;
		this.running = true;
		this.client = client;
		const log = getLogger("BoostMaintenance");
		log.info("Boost maintenance task started");

		this.initialTimer = setTimeout(() => {
			this.reconcileAll(client, true).catch((err) => {
				log.error("Initial boost reconciliation failed:", err);
			});
		}, 5000);
	},

	async reconcileAll(client, full) {
		const prisma = client.db?.prisma;
		if (!prisma || !this.running) return;
		try {
			const configs = await prisma.guildBoostConfig.findMany({
				where: { enabled: true, trackingEnabled: true },
				select: { guildId: true },
			});
			for (const { guildId } of configs) {
				if (!this.running) return;
				const guild = client.guilds.cache.get(guildId);
				if (!guild) continue;
				try {
					if (full) {
						await reconcileGuild({ client, guild, full: true });
					} else {
						await sweepGuild({ client, guild });
					}
				} catch (err) {
					getLogger("BoostMaintenance").error(
						`Boost ${full ? "reconcile" : "sweep"} failed for ${guildId}: ${err.message}`,
					);
				}
			}
		} finally {
			if (this.running) {
				this.timer = setTimeout(() => {
					this.reconcileAll(client, false).catch((err) => {
						getLogger("BoostMaintenance").error(
							"Boost sweep failed:",
							err,
						);
					});
				}, 15 * 60 * 1000);
			}
		}
	},

	cleanUp() {
		this.running = false;
		if (this.timer) clearTimeout(this.timer);
		if (this.initialTimer) clearTimeout(this.initialTimer);
		this.timer = null;
		this.initialTimer = null;
	},

	recheck(client) {
		this.cleanUp();
		this.execute(client);
	},
};

