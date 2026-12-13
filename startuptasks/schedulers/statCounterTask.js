const { getLogger } = require("../../lib/logger");
const { refreshCounter } = require("../../lib/counterRefresh");

const TICK_MS = 10 * 60 * 1000;

module.exports = {
	name: "statCounterTask",
	description: "Renames stat-counter voice channels",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	timer: null,

	async execute(client) {
		const log = getLogger("StatCounters");
		const run = async () => {
			const prisma = client.db?.prisma;
			if (!prisma) return;
			const rows = await prisma.statCounter.findMany().catch(() => []);
			for (const row of rows) {
				const guild = client.guilds.cache.get(row.guildId);
				if (!guild) continue;
				await refreshCounter(guild, row).catch((err) => {
					log.warn(`Counter ${row.id} failed: ${err.message}`);
				});
			}
		};
		setTimeout(() => run().catch((err) => log.error(err)), 20_000);
		this.timer = setInterval(() => {
			run().catch((err) => log.error(err));
		}, TICK_MS);
		this.timer.unref?.();
	},

	cleanUp() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
	},
};
