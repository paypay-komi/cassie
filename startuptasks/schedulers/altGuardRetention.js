// AI-assisted: scheduled retention purge for alt-guard data. Runs on shard 0.
// IMPORTANT: the guild-scoped IP hashes (IpAssociation) and verification
// records (MemberVerification) are intentionally KEPT indefinitely — they are
// one-way, server-scoped, and required for long-term alt detection. Only the
// review history (AltFlag), detection logs (VerificationLog) and expired
// lookup cache are purged.
const { getLogger } = require("../../lib/logger");

const TICK_MS = 6 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 30 * 1000;

module.exports = {
	name: "altGuardRetention",
	description: "Purges alt-guard data past its retention window",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,
	running: false,

	async execute(client) {
		const log = getLogger("AltGuardRetention");
		if (this.running) return;
		this.running = true;

		const tick = async () => {
			if (!this.running) return;
			try {
				await this.runDue(client);
			} catch (err) {
				log.error("Alt-guard retention tick failed:", err);
			} finally {
				if (this.running) this.timer = setTimeout(tick, TICK_MS);
			}
		};

		this.timer = setTimeout(tick, STARTUP_DELAY_MS);
		log.info("Alt-guard retention scheduler started");
	},

	async runDue(client) {
		const prisma = client.db?.prisma;
		if (!prisma) return;
		const log = getLogger("AltGuardRetention");
		const now = new Date();

		const configs = await prisma.altGuardConfig
			.findMany({ select: { guildId: true, retentionDays: true } })
			.catch(() => []);

		let removed = 0;
		for (const cfg of configs) {
			if (!this.running) return;
			const days = Math.max(1, cfg.retentionDays || 90);
			const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
			try {
				const results = await prisma.$transaction([
					prisma.altFlag.deleteMany({
						where: { guildId: cfg.guildId, createdAt: { lt: cutoff } },
					}),
					prisma.verificationLog.deleteMany({
						where: { guildId: cfg.guildId, createdAt: { lt: cutoff } },
					}),
				]);
				removed += results.reduce((sum, r) => sum + (r.count || 0), 0);
			} catch (err) {
				log.warn?.(`retention purge failed for ${cfg.guildId}: ${err.message}`);
			}
		}

		const cache = await prisma.ipLookupCache
			.deleteMany({ where: { expiresAt: { lt: now } } })
			.catch(() => ({ count: 0 }));
		removed += cache.count || 0;

		if (removed > 0) {
			log.info(`Purged ${removed} expired alt-guard rows`);
		}
	},

	cleanup() {
		this.running = false;
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	},
};
