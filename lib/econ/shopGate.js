/**
 * Shop-ban check for the existing server shop.
 * Missing tables or an old Prisma client must not break c.shop.
 */

const BAN = "🐰 You're shop-banned in this burrow, so this stall won't sell to you. Ask a manager if that's a mistake.";

async function isShopBanned(prisma, guildId, userId) {
	if (!prisma?.econGuildConfig?.findUnique || !guildId || !userId) return false;
	try {
		const row = await prisma.econGuildConfig.findUnique({ where: { guildId } });
		const bans = Array.isArray(row?.shopBans) ? row.shopBans : [];
		return bans.includes(String(userId));
	} catch {
		return false;
	}
}

async function banText(prisma, guildId, userId) {
	if (await isShopBanned(prisma, guildId, userId)) return BAN;
	return null;
}

module.exports = { isShopBanned, banText, BAN };
