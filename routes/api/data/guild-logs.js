const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const ml = require("../../../lib/messageLog");
const cache = require("../../../lib/deletedMessageCache");

const CHANNEL_RE = /^\d{17,20}$/;
const SPOILER_MODES = ["include", "hide", "ignore"];
const BOOL_FIELDS = [
	"enabled",
	"logDeletes",
	"logEdits",
	"logBulk",
	"includeBot",
	"includeText",
	"includeAuthor",
	"includeAuthorId",
	"includeAvatar",
	"includeChannel",
	"includeTimestamp",
	"includeLink",
	"includeAttachments",
	"includeEmbeds",
	"includeStickers",
];

function clampTtl(value) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return 30;
	return Math.min(3650, Math.max(1, n));
}

function buildDestinationData(input) {
	const src = input && typeof input === "object" ? input : {};
	const data = {};
	if (src.name !== undefined) data.name = String(src.name).slice(0, 60) || "Destination";
	if (src.channelId !== undefined) {
		data.channelId =
			src.channelId && CHANNEL_RE.test(String(src.channelId))
				? String(src.channelId)
				: null;
	}
	if (src.position !== undefined) {
		data.position = Math.max(0, Number.parseInt(src.position, 10) || 0);
	}
	for (const field of BOOL_FIELDS) {
		if (src[field] !== undefined) data[field] = Boolean(src[field]);
	}
	if (src.spoilerMedia !== undefined) {
		data.spoilerMedia = SPOILER_MODES.includes(src.spoilerMedia)
			? src.spoilerMedia
			: "include";
	}
	if (src.filters !== undefined) data.filters = ml.normalizeFilters(src.filters);
	if (src.scopes !== undefined) data.scopes = ml.normalizeScopes(src.scopes);
	return data;
}

module.exports = {
	path: "/api/data/guild-logs",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}
		const { guildId, action } = req.body || {};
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

		const ensureConfig = () =>
			db.prisma.guildLogConfig.upsert({
				where: { guildId },
				create: { guildId },
				update: {},
			});

		try {
			if (action === "config") {
				const { config } = req.body || {};
				const data = {};
				if (config?.enabled !== undefined) data.enabled = Boolean(config.enabled);
				if (config?.attribution !== undefined) {
					data.attribution = Boolean(config.attribution);
				}
				if (config?.cacheTtlDays !== undefined) {
					data.cacheTtlDays = clampTtl(config.cacheTtlDays);
				}
				await ensureConfig();
				const result = await db.prisma.guildLogConfig.update({
					where: { guildId },
					data,
				});
				cache.invalidateGuild(guildId);
				return res.json({ ok: true, config: result });
			}

			if (action === "destination-add") {
				await ensureConfig();
				const preset =
					req.body.preset && ml.PRESETS[req.body.preset]
						? ml.PRESETS[req.body.preset].destination
						: null;
				const count = await db.prisma.guildLogDestination.count({
					where: { guildId },
				});
				const merged = { ...(preset || {}), ...(req.body.destination || {}) };
				const data = buildDestinationData({
					...merged,
					name: merged.name || `Destination ${count + 1}`,
				});
				const result = await db.prisma.guildLogDestination.create({
					data: { guildId, position: count, ...data },
				});
				cache.invalidateGuild(guildId);
				return res.json({ ok: true, destination: result });
			}

			if (action === "destination-save") {
				const { id, destination } = req.body || {};
				if (!id) {
					return res.status(400).json({ ok: false, error: "missing id" });
				}
				const data = buildDestinationData(destination || {});
				const updated = await db.prisma.guildLogDestination.updateMany({
					where: { id, guildId },
					data,
				});
				if (!updated.count) {
					return res.status(404).json({ ok: false, error: "not found" });
				}
				cache.invalidateGuild(guildId);
				const result = await db.prisma.guildLogDestination.findFirst({
					where: { id, guildId },
				});
				return res.json({ ok: true, destination: result });
			}

			if (action === "destination-remove") {
				const { id } = req.body || {};
				if (!id) {
					return res.status(400).json({ ok: false, error: "missing id" });
				}
				await db.prisma.guildLogDestination.deleteMany({
					where: { id, guildId },
				});
				cache.invalidateGuild(guildId);
				return res.json({ ok: true });
			}

			if (action === "destination-toggle") {
				const { id, enabled } = req.body || {};
				if (!id) {
					return res.status(400).json({ ok: false, error: "missing id" });
				}
				const updated = await db.prisma.guildLogDestination.updateMany({
					where: { id, guildId },
					data: { enabled: Boolean(enabled) },
				});
				if (!updated.count) {
					return res.status(404).json({ ok: false, error: "not found" });
				}
				cache.invalidateGuild(guildId);
				return res.json({ ok: true });
			}

			if (action === "reorder") {
				const { order } = req.body || {};
				if (!Array.isArray(order)) {
					return res.status(400).json({ ok: false, error: "order must be an array" });
				}
				await Promise.all(
					order.map((id, index) =>
						db.prisma.guildLogDestination.updateMany({
							where: { id: String(id), guildId },
							data: { position: index },
						}),
					),
				);
				cache.invalidateGuild(guildId);
				return res.json({ ok: true });
			}

			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
