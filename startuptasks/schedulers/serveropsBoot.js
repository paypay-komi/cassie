const runtime = require("../../lib/serverops/runtime");
const { getLogger } = require("../../lib/logger");

const log = getLogger("Serverops");

module.exports = {
	name: "serveropsBoot",
	description: "Register burrow scripts and poll alerts, schedules, counters, and giveaways",
	prerequisites: ["startPrisma", "loadTextCommands"],
	needsReadyClient: true,
	timer: null,

	async execute(client) {
		await runtime.registerScripts(client).catch((err) => log.warn("script register skipped", err?.message || err));
		if (client.shard && client.shard.ids[0] !== 0) return;
		const run = () => runtime.tick(client).catch((err) => log.warn("tick skipped", err?.message || err));
		setTimeout(run, 15000).unref?.();
		this.timer = setInterval(run, 60 * 1000);
		this.timer.unref?.();
		log.info("Burrow tick started");
	},

	cleanUp() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
	},
};
