const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const automod = require("../../../lib/automod");
const { ensureConfig } = require("../../../lib/automod");

const FILTER_TYPES = new Set([
	...automod.CORE_FILTER_TYPES,
	...automod.IMAGE_FILTER_TYPES,
	...automod.REACTION_FILTER_TYPES,
]);

function bad(res, error) {
	return res.status(400).json({ ok: false, error });
}

function validFilterType(value) {
	const type = String(value || "").trim();
	if (FILTER_TYPES.has(type)) return type;
	if (type.startsWith("regex:")) {
		const name = type.slice("regex:".length).trim();
		if (name && name.length <= 60) return `regex:${name}`;
	}
	return null;
}

function cleanDomains(value) {
	if (value === undefined) return undefined;
	if (!Array.isArray(value)) return null;
	const entries = value
		.map((entry) => String(entry).trim())
		.filter(Boolean)
		.map((entry) => entry.slice(0, 200))
		.slice(0, 100);
	return [...new Set(entries)];
}

module.exports = {
	path: "/api/data/guild-automod-role-overrides",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, filterType, roleId, mode, values } = req.body || {};
		if (!guildId || !action) {
			return bad(res, "missing required fields");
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
			if (action === "remove") {
				const cleanType = filterType ? validFilterType(filterType) : null;
				if (filterType && !cleanType) return bad(res, "invalid filter type");
				if (roleId && !/^\d{17,20}$/.test(String(roleId))) {
					return bad(res, "invalid role");
				}
				const where = { configId: guildId };
				if (cleanType) where.filterType = cleanType;
				if (roleId) where.roleId = String(roleId);
				if (mode) {
					if (!automod.ROLE_OVERRIDE_MODES.includes(mode)) {
						return bad(res, "invalid mode");
					}
					where.mode = mode;
				}
				await db.prisma.automodRoleOverride.deleteMany({ where });
				return res.json({ ok: true });
			}

			if (action !== "set") return bad(res, "invalid action");

			const cleanType = validFilterType(filterType);
			if (!cleanType) return bad(res, "invalid filter type");
			if (!roleId || !/^\d{17,20}$/.test(String(roleId))) {
				return bad(res, "invalid role");
			}
			if (!automod.ROLE_OVERRIDE_MODES.includes(mode)) {
				return bad(res, "invalid mode");
			}
			if (mode === "allow" && !cleanType.startsWith("regex:")) {
				const domains = cleanDomains(values);
				if (domains === null) return bad(res, "values must be an array");
			}

			const domains =
				mode === "allow" ? cleanDomains(values) ?? [] : [];
			await ensureConfig(db.prisma, guildId);
			const result = await db.prisma.automodRoleOverride.upsert({
				where: {
					configId_filterType_roleId_mode: {
						configId: guildId,
						filterType: cleanType,
						roleId: String(roleId),
						mode,
					},
				},
				create: {
					configId: guildId,
					filterType: cleanType,
					roleId: String(roleId),
					mode,
					values: domains,
				},
				update: { values: domains },
			});
			return res.json({ ok: true, override: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
