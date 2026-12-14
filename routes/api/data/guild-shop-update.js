const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");
const shop = require("../../../lib/shop");

function intOrNull(value, { min = 0, max = 1_000_000_000, allowNull = true } = {}) {
	if (value == null || value === "") return allowNull ? null : undefined;
	const n = Number(value);
	if (!Number.isInteger(n) || n < min || n > max) return undefined;
	return n;
}

module.exports = {
	path: "/api/data/guild-shop-update",
	method: "post",
	async handler(req, res) {
		if (!req.session?.user) return res.status(401).json({ ok: false, error: "unauthorized" });
		const { guildId, action, item, id } = req.body || {};
		if (!guildId || !action) return res.status(400).json({ ok: false, error: "missing fields" });
		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		return withPrismaHttp(res, async () => {
			if (action === "delete") {
				if (!id) return res.status(400).json({ ok: false, error: "missing id" });
				await db.prisma.shopItem.deleteMany({ where: { id, guildId } });
				return res.json({ ok: true });
			}
			if (action !== "save") return res.status(400).json({ ok: false, error: "unknown action" });

			const name = shop.normalizeName(item?.name);
			const price = intOrNull(item?.price, { allowNull: false });
			if (!name || price == null) {
				return res.status(400).json({ ok: false, error: "name and price required" });
			}
			const sellRaw = intOrNull(item?.sellPrice);
			const sellPrice = sellRaw === 0 ? null : sellRaw;
			if (item?.sellPrice !== "" && item?.sellPrice != null && sellRaw === undefined) {
				return res.status(400).json({ ok: false, error: "bad sell price" });
			}
			const data = {
				name,
				nameKey: shop.nameKey(name),
				description: String(item.description || "").slice(0, 200),
				price,
				sellPrice: sellPrice === undefined ? null : sellPrice,
				stock: intOrNull(item.stock),
				maxOwn: intOrNull(item.maxOwn),
				roleId: String(item.roleId || "").match(/^\d{17,20}$/) ? item.roleId : null,
				enabled: item.enabled !== false,
			};
			if (data.stock === undefined || data.maxOwn === undefined) {
				return res.status(400).json({ ok: false, error: "bad number" });
			}
			if (id) {
				const existing = await db.prisma.shopItem.findFirst({ where: { id, guildId } });
				if (!existing) return res.status(404).json({ ok: false, error: "not found" });
				const saved = await db.prisma.shopItem.update({ where: { id }, data });
				return res.json({ ok: true, item: saved });
			}
			const count = await db.prisma.shopItem.count({ where: { guildId } });
			if (count >= 40) return res.status(400).json({ ok: false, error: "shop is full" });
			const saved = await db.prisma.shopItem.upsert({
				where: { guildId_nameKey: { guildId, nameKey: data.nameKey } },
				create: { guildId, ...data },
				update: data,
			});
			return res.json({ ok: true, item: saved });
		});
	},
};
