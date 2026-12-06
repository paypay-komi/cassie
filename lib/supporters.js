// Public supporter ledger. Donations are optional and never unlock features.
const prisma = require("../prisma/client");

function db() {
	return prisma;
}

const TIER_RANK = {
	supporter: 1,
	big_money: 2,
};

function tierRank(tier) {
	return TIER_RANK[String(tier || "").toLowerCase()] || 0;
}

function normalizeCents(value) {
	const n = Math.round(Number(value) || 0);
	return Number.isFinite(n) && n > 0 ? n : 0;
}

async function recordSupporter({
	userId,
	displayName = null,
	avatarUrl = null,
	amountCents = 0,
	currency = "usd",
	tier = "supporter",
	source = "discord_sku",
	skuId = null,
	entitlementId = null,
} = {}) {
	if (!userId) return null;

	const prisma = db();
	const existing = await prisma.supporter.findUnique({ where: { userId } });
	const cents = normalizeCents(amountCents);
	const incomingTier = String(tier || "supporter").toLowerCase();
	const finalTier =
		tierRank(incomingTier) > tierRank(existing?.tier)
			? incomingTier
			: existing?.tier || incomingTier;

	const base = {
		displayName: displayName || existing?.displayName || null,
		avatarUrl: avatarUrl || existing?.avatarUrl || null,
		currency: currency || existing?.currency || "usd",
		tier: finalTier,
		source: source || existing?.source || "discord_sku",
		lastSkuId: skuId || existing?.lastSkuId || null,
		lastEntitlementId: entitlementId || existing?.lastEntitlementId || null,
	};

	if (!existing) {
		return prisma.supporter.create({
			data: {
				userId,
				...base,
				totalCents: cents,
				purchases: 1,
			},
		});
	}

	return prisma.supporter.update({
		where: { userId },
		data: {
			...base,
			totalCents: { increment: cents },
			purchases: { increment: 1 },
		},
	});
}

async function listSupporters({ limit = 100, includeHidden = false } = {}) {
	const take = Math.min(Math.max(Number(limit) || 100, 1), 200);
	return db().supporter.findMany({
		where: includeHidden ? {} : { hidden: false },
		orderBy: [{ totalCents: "desc" }, { updatedAt: "desc" }],
		take,
	});
}

async function getSupporterTotals() {
	const prisma = db();
	const [agg, count] = await Promise.all([
		prisma.supporter.aggregate({
			where: { hidden: false },
			_sum: { totalCents: true },
		}),
		prisma.supporter.count({ where: { hidden: false } }),
	]);
	return {
		count,
		totalCents: agg?._sum?.totalCents || 0,
	};
}

async function getSupporter(userId) {
	if (!userId) return null;
	return db().supporter.findUnique({ where: { userId } });
}

async function setSupporterHidden(userId, hidden) {
	if (!userId) return null;
	return db()
		.supporter.update({
			where: { userId },
			data: { hidden: Boolean(hidden) },
		})
		.catch(() => null);
}

async function removeSupporter(userId) {
	if (!userId) return null;
	return db()
		.supporter.delete({ where: { userId } })
		.catch(() => null);
}

module.exports = {
	recordSupporter,
	listSupporters,
	getSupporterTotals,
	getSupporter,
	setSupporterHidden,
	removeSupporter,
};
