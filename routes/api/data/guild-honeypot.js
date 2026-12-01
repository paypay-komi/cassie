const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const honeypot = require("../../../lib/honeypot");

const SNOWFLAKE_RE = /^\d{17,20}$/;
const TARGET_TYPES = new Set(["user", "role"]);

function buildChannelData(body) {
	const data = {};
	if (body.enabled !== undefined) data.enabled = Boolean(body.enabled);
	if (body.punishment !== undefined) {
		data.action = honeypot.normalizeAction(body.punishment);
	}
	if (body.timeoutSeconds !== undefined) {
		data.timeoutSeconds = honeypot.clampInt(
			body.timeoutSeconds,
			3600,
			1,
			2419200,
		);
	}
	if (body.deleteMessage !== undefined) data.deleteMessage = Boolean(body.deleteMessage);
	if (body.includeBots !== undefined) data.includeBots = Boolean(body.includeBots);
	if (body.notifyDm !== undefined) data.notifyDm = Boolean(body.notifyDm);
	if (body.createCase !== undefined) data.createCase = Boolean(body.createCase);
	if (body.alertChannelId !== undefined) {
		const id = String(body.alertChannelId || "");
		data.alertChannelId = SNOWFLAKE_RE.test(id) ? id : null;
	}
	if (body.reason !== undefined) {
		const reason = String(body.reason || "").trim().slice(0, 400);
		data.reason = reason || null;
	}
	return data;
}

module.exports = {
	path: "/api/data/guild-honeypot",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const body = req.body || {};
		const { guildId, action } = body;
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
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
			if (action === "save") {
				const channelId = String(body.channelId || "");
				if (!SNOWFLAKE_RE.test(channelId)) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const data = buildChannelData(body);
				const row = await db.prisma.honeypotChannel.upsert({
					where: { guildId_channelId: { guildId, channelId } },
					create: { guildId, channelId, ...data },
					update: data,
				});
				honeypot.invalidateGuild(guildId);
				return res.json({ ok: true, channel: row });
			}

			if (action === "toggle") {
				const channelId = String(body.channelId || "");
				if (!SNOWFLAKE_RE.test(channelId)) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const existing = await db.prisma.honeypotChannel.findUnique({
					where: { guildId_channelId: { guildId, channelId } },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "honeypot not found" });
				}
				const row = await db.prisma.honeypotChannel.update({
					where: { id: existing.id },
					data: { enabled: Boolean(body.enabled) },
				});
				honeypot.invalidateGuild(guildId);
				return res.json({ ok: true, channel: row });
			}

			if (action === "remove") {
				const channelId = String(body.channelId || "");
				if (!SNOWFLAKE_RE.test(channelId)) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const result = await db.prisma.honeypotChannel.deleteMany({
					where: { guildId, channelId },
				});
				honeypot.invalidateGuild(guildId);
				return res.json({ ok: true, removed: result.count });
			}

			if (action === "exempt-add") {
				const targetType = String(body.targetType || "");
				const targetId = String(body.targetId || "");
				if (!TARGET_TYPES.has(targetType)) {
					return res.status(400).json({ ok: false, error: "invalid target type" });
				}
				if (!SNOWFLAKE_RE.test(targetId)) {
					return res.status(400).json({ ok: false, error: "invalid target" });
				}
				const row = await db.prisma.honeypotExemption.upsert({
					where: {
						guildId_targetType_targetId: { guildId, targetType, targetId },
					},
					create: { guildId, targetType, targetId },
					update: {},
				});
				honeypot.invalidateGuild(guildId);
				return res.json({ ok: true, exemption: row });
			}

			if (action === "exempt-remove") {
				const targetType = String(body.targetType || "");
				const targetId = String(body.targetId || "");
				if (!TARGET_TYPES.has(targetType) || !SNOWFLAKE_RE.test(targetId)) {
					return res.status(400).json({ ok: false, error: "invalid target" });
				}
				const result = await db.prisma.honeypotExemption.deleteMany({
					where: { guildId, targetType, targetId },
				});
				honeypot.invalidateGuild(guildId);
				return res.json({ ok: true, removed: result.count });
			}

			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
