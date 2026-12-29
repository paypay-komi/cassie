const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const automod = require("../../../lib/automod");
const automodNative = require("../../../lib/automodNative");
const { parseDuration } = require("../../../lib/duration");

function bad(res, error) {
	return res.status(400).json({ ok: false, error });
}

module.exports = {
	path: "/api/data/guild-automod-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config } = req.body || {};
		if (!guildId) return bad(res, "missing guildId");
		if (!config || typeof config !== "object") {
			return bad(res, "missing config");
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

			if (config.logChannelId !== undefined) {
				if (
					config.logChannelId !== null &&
					typeof config.logChannelId !== "string"
				) {
					return bad(res, "invalid logChannelId");
				}
				data.logChannelId = config.logChannelId || null;
			}

			if (config.deleteMessage !== undefined) {
				data.deleteMessage = Boolean(config.deleteMessage);
			}

			if (config.punishments !== undefined && config.punishment !== undefined) {
				return bad(res, "Use punishments or punishment, not both.");
			}

			if (config.punishments !== undefined) {
				const error = automod.validateActions(config.punishments);
				if (error) return bad(res, error);
				data.punishments = automod.normalizeActions(config.punishments);
				data.punishment =
					automod.legacyPunishment(
						data.punishments,
						config.deleteMessage ?? true,
					) || "delete";
			}

			if (config.punishment !== undefined) {
				const punishment = String(config.punishment || "").toLowerCase();
				if (punishment === "delete") {
					data.punishments = [];
					data.deleteMessage = true;
					data.punishment = "delete";
				} else if (automod.MEMBER_ACTIONS.includes(punishment)) {
					data.punishments = [punishment];
					data.punishment = punishment;
				} else {
					return bad(res, `Unknown punishment: ${config.punishment}`);
				}
			}

			if (config.punishmentDuration !== undefined) {
				const raw = config.punishmentDuration;
				const empty = raw === null || raw === "";
				const duration = empty ? 0 : parseDuration(raw);
				if (
					!Number.isInteger(duration) ||
					duration < 0 ||
					duration > 2419200
				) {
					return bad(
						res,
						"Timeout duration must be 0-2419200 seconds or a duration like 1h 30m.",
					);
				}
				data.punishmentDuration = duration;
			}

			if (config.strikesEnabled !== undefined) {
				data.strikesEnabled = Boolean(config.strikesEnabled);
			}

			if (config.maxStrikes !== undefined) {
				const maxStrikes = Number(config.maxStrikes);
				if (!Number.isInteger(maxStrikes) || maxStrikes < 1 || maxStrikes > 50) {
					return bad(res, "Max strikes must be 1-50.");
				}
				data.maxStrikes = maxStrikes;
			}

			if (config.strikeDecayHours !== undefined) {
				const hours = Number(config.strikeDecayHours);
				if (!Number.isInteger(hours) || hours < 0 || hours > 8760) {
					return bad(res, "Strike decay must be 0-8760 hours.");
				}
				data.strikeDecayHours = hours;
			}

			const result = await db.prisma.automodConfig.upsert({
				where: { guildId },
				create: { guildId, ...data },
				update: data,
			});

			// The native mention rule follows the master switch and log channel.
			const warning = data.enabled !== undefined || data.logChannelId !== undefined
				? await automodNative.resyncMentionRule(db.prisma, req.app?.locals?.client, guildId)
				: null;

			return res.json({ ok: true, config: result, ...(warning ? { warning } : {}) });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
