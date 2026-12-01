const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const inactivity = require("../../../lib/inactivity");
const { parseDuration } = require("../../../lib/duration");

const CHANNEL_RE = /^\d{17,20}$/;

function cleanChannelList(value) {
	if (value === undefined) return undefined;
	if (!Array.isArray(value)) return null;
	const entries = value
		.map((entry) => String(entry).trim())
		.filter((entry) => CHANNEL_RE.test(entry))
		.slice(0, 50);
	return [...new Set(entries)];
}

module.exports = {
	path: "/api/data/guild-automod-inactivity",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}
		if (!config || typeof config !== "object") {
			return res.status(400).json({ ok: false, error: "missing config" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		try {
			const data = {};
			if (config.enabled !== undefined) data.enabled = Boolean(config.enabled);
			if (config.autoPurgeEnabled !== undefined) {
				data.autoPurgeEnabled = Boolean(config.autoPurgeEnabled);
			}
			if (config.exemptStaff !== undefined) {
				data.exemptStaff = Boolean(config.exemptStaff);
			}
			if (config.thresholdDays !== undefined) {
				data.thresholdDays = inactivity.clampThresholdDays(config.thresholdDays);
			}
			if (config.scanIntervalDays !== undefined) {
				data.scanIntervalDays = inactivity.clampIntervalDays(
					config.scanIntervalDays,
				);
			}
			if (config.banDeleteSeconds !== undefined) {
				const seconds = parseDuration(config.banDeleteSeconds);
				if (seconds === null) {
					return res.status(400).json({
						ok: false,
						error: "Ban delete must be seconds or a duration like 1h, 7d.",
					});
				}
				data.banDeleteSeconds = inactivity.clampBanDeleteSeconds(seconds);
			}
			if (config.actionNotify !== undefined) {
				data.actionNotify = Boolean(config.actionNotify);
			}
			if (config.actionJail !== undefined) {
				data.actionJail = Boolean(config.actionJail);
			}
			if (config.actionKick !== undefined) {
				data.actionKick = Boolean(config.actionKick);
			}
			if (config.actionBan !== undefined) {
				data.actionBan = Boolean(config.actionBan);
			}
			if (config.notifyTemplate !== undefined) {
				data.notifyTemplate =
					config.notifyTemplate === null
						? null
						: String(config.notifyTemplate).slice(0, 1000) || null;
			}
			if (config.logChannelId !== undefined) {
				if (
					config.logChannelId !== null &&
					!CHANNEL_RE.test(String(config.logChannelId))
				) {
					return res.status(400).json({ ok: false, error: "invalid log channel" });
				}
				data.logChannelId = config.logChannelId || null;
			}
			if (config.logDisabled !== undefined) {
				data.logDisabled = Boolean(config.logDisabled);
			}
			if (config.ignoreChannelIds !== undefined) {
				const channels = cleanChannelList(config.ignoreChannelIds);
				if (channels === null) {
					return res
						.status(400)
						.json({ ok: false, error: "ignoreChannelIds must be an array" });
				}
				data.ignoreChannelIds = channels;
			}

			const existing = await db.prisma.automodInactivityConfig.findUnique({
				where: { guildId },
			});
			// Stamp the tracking start the moment monitoring is switched on, so
			// members are never judged on activity from before it was enabled.
			if (data.enabled === true && !existing?.enabled) {
				data.trackingSince = new Date();
			}

			let result = await db.prisma.automodInactivityConfig.upsert({
				where: { guildId },
				create: { guildId, ...data },
				update: data,
			});

			// First time auto purge is switched on, seed the next run.
			if (result.autoPurgeEnabled && !result.nextScanAt) {
				result = await db.prisma.automodInactivityConfig.update({
					where: { guildId },
					data: {
						nextScanAt: inactivity.computeNextScanAt(result.scanIntervalDays),
					},
				});
			}

			inactivity.invalidateIgnoreCache(guildId);

			return res.json({ ok: true, config: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
