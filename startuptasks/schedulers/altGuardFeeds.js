// AI-assisted: keeps the free local IP datasets fresh (Tor exit list +
// public VPN/datacenter lists) so the "local" provider works with no API keys.
// Runs on shard 0 shortly after startup, then every 6 hours so rotating VPN
// exit IPs are picked up quickly.
const { getLogger } = require("../../lib/logger");
const ipIntel = require("../../lib/ipIntel");

const TICK_MS = 6 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 30 * 1000;

module.exports = {
	name: "altGuardFeeds",
	description: "Downloads free IP intelligence datasets for the local provider",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,
	running: false,

	async execute() {
		const log = getLogger("AltGuardFeeds");
		if (this.running) return;
		this.running = true;

		const tick = async () => {
			if (!this.running) return;
			try {
				const out = await ipIntel.refreshFeeds();
				log.info(
					`Alt-guard feeds refreshed (${Object.entries(out)
						.map(([k, v]) => `${k}=${v}`)
						.join(", ")}) into ${ipIntel.localDir()}`,
				);
			} catch (err) {
				log.warn?.(`feed refresh failed: ${err.message}`);
			} finally {
				if (this.running) this.timer = setTimeout(tick, TICK_MS);
			}
		};

		this.timer = setTimeout(tick, STARTUP_DELAY_MS);
		log.info("Alt-guard feed scheduler started");
	},

	cleanup() {
		this.running = false;
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	},
};
