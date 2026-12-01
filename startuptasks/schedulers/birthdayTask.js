// AI-assisted: daily birthday announcements. Runs on shard 0 and dispatches each
// guild to the shard that owns it. Members are matched by their own timezone.
const { getLogger } = require("../../lib/logger");
const birthday = require("../../lib/birthday");

const TICK_MS = 30 * 60 * 1000;
const STARTUP_DELAY_MS = 10000;

module.exports = {
	name: "birthdayTask",
	description: "Announces member birthdays at their chosen local hour",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,

	async execute(client) {
		const log = getLogger("Birthday");
		const run = async () => {
			try {
				await this.tick(client);
			} catch (err) {
				log.error("Birthday tick failed:", err);
			}
		};
		this.timer = setTimeout(async () => {
			await run();
			this.timer = setInterval(run, TICK_MS);
			this.timer.unref?.();
		}, STARTUP_DELAY_MS);
		log.info("Birthday task started");
	},

	async tick(client) {
		const prisma = client.db?.prisma;
		if (!prisma) return;
		const configs = await prisma.birthdayConfig.findMany({
			where: { enabled: true, channelId: { not: null } },
		});
		if (!configs.length) return;
		const birthdays = await prisma.userBirthday.findMany();
		if (!birthdays.length) return;
		const tzs = await prisma.userTimezone
			.findMany({ select: { userId: true, minsOffset: true } })
			.catch(() => []);
		const tzMap = new Map(tzs.map((t) => [t.userId, t.minsOffset || 0]));

		const nowMs = Date.now();
		const byHour = new Map(); // local hour -> [{ userId, dateStr }]
		for (const b of birthdays) {
			const offset = tzMap.get(b.userId) || 0;
			const local = birthday.localParts(nowMs, offset);
			if (local.month === b.month && local.day === b.day) {
				const arr = byHour.get(local.hour) || [];
				arr.push({ userId: b.userId, dateStr: local.dateStr });
				byHour.set(local.hour, arr);
			}
		}

		for (const cfg of configs) {
			const candidates = byHour.get(cfg.hour) || [];
			if (!candidates.length) continue;
			const cfgLite = {
				channelId: cfg.channelId,
				hour: cfg.hour,
				message: cfg.message,
				ping: cfg.ping,
				dm: cfg.dm,
			};

			if (!client.shard) {
				const guild = client.guilds.cache.get(cfg.guildId);
				if (!guild) continue;
				for (const candidate of candidates) {
					await birthday.announce(client, guild, cfgLite, candidate).catch(() => {});
				}
			} else {
				await client.shard
					.broadcastEval(
						async (c, ctx) => {
							const guild = c.guilds.cache.get(ctx.guildId);
							if (!guild || !c.birthday) return null;
							for (const candidate of ctx.candidates) {
								await c.birthday
									.announce(c, guild, ctx.cfg, candidate)
									.catch(() => {});
							}
							return true;
						},
						{ context: { guildId: cfg.guildId, candidates, cfg: cfgLite } },
					)
					.catch(() => {});
			}
		}
	},

	cleanUp() {
		if (this.timer) {
			clearTimeout(this.timer);
			clearInterval(this.timer);
			this.timer = null;
		}
	},

	recheck(client) {
		this.cleanUp();
		this.execute(client);
	},
};
