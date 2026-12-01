// AI-assisted: prunes expired deleted-message cache files. Runs on every shard
// (each shard owns its own in-memory index); disk removals are force-safe.
const { getLogger } = require("../../lib/logger");
const cache = require("../../lib/deletedMessageCache");

const SWEEP_INTERVAL_MS = 30 * 60 * 1000;

module.exports = {
	name: "messageLogCacheSweep",
	description: "Prunes expired deleted-message cache files",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	timer: null,

	async execute(client) {
		const log = getLogger("MsgCacheSweep");
		const run = async () => {
			try {
				await cache.sweep(client);
			} catch (err) {
				log.warn(`Sweep failed: ${err.message}`);
			}
		};
		await run();
		this.timer = setInterval(run, SWEEP_INTERVAL_MS);
		this.timer.unref?.();
		log.info("Message log cache sweeper started");
	},

	cleanUp() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
	},

	recheck(client) {
		this.cleanUp();
		this.execute(client);
	},
};
