const MAX_QTY = 25;
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} '-]{0,39}$/u;

function normalizeName(raw) {
	const name = String(raw || "").trim().replace(/\s+/g, " ");
	if (!NAME_RE.test(name)) return null;
	return name;
}

function nameKey(name) {
	return name.toLowerCase();
}

function parseQuantity(raw, fallback = 1) {
	if (raw == null || raw === "") return fallback;
	const n = Number(raw);
	if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) return null;
	return n;
}

function planPurchase({ item, balance, owned, quantity }) {
	if (!item || item.enabled === false) return { ok: false, error: "missing" };
	if (quantity == null) return { ok: false, error: "bad_quantity" };
	if (!Number.isInteger(item.price) || item.price < 0) return { ok: false, error: "bad_price" };
	if (item.stock != null && quantity > item.stock) {
		return { ok: false, error: "stock", stock: item.stock };
	}
	const have = owned || 0;
	if (item.maxOwn != null && have + quantity > item.maxOwn) {
		return { ok: false, error: "limit", maxOwn: item.maxOwn };
	}
	const cost = item.price * quantity;
	if (!Number.isSafeInteger(cost)) return { ok: false, error: "bad_price" };
	if ((balance || 0) < cost) return { ok: false, error: "broke", cost };
	return {
		ok: true,
		cost,
		stockAfter: item.stock == null ? null : item.stock - quantity,
	};
}

function planSale({ item, owned, quantity }) {
	if (!item) return { ok: false, error: "missing" };
	if (item.sellPrice == null) return { ok: false, error: "unsellable" };
	if (quantity == null) return { ok: false, error: "bad_quantity" };
	if ((owned || 0) < quantity) return { ok: false, error: "not_enough", owned: owned || 0 };
	const payout = item.sellPrice * quantity;
	if (!Number.isSafeInteger(payout) || payout < 0) return { ok: false, error: "bad_price" };
	return { ok: true, payout };
}

/**
 * `c.shop add <price> <name> [--sell n] [--stock n] [--max n] [--role @role]`
 * `--sell 0` means the item cannot be sold back.
 */
function parseShopAdd(args) {
	if (!args?.length) return { error: "usage" };
	const price = Number(args[0]);
	if (!Number.isInteger(price) || price < 0 || price > 1_000_000_000) return { error: "price" };

	const nameParts = [];
	let sellPrice;
	let stock;
	let maxOwn;
	let roleId;
	for (let i = 1; i < args.length; i++) {
		const token = args[i];
		if (token === "--sell" || token === "--stock" || token === "--max") {
			const n = Number(args[++i]);
			if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) return { error: "flag" };
			if (token === "--sell") sellPrice = n === 0 ? null : n;
			if (token === "--stock") stock = n;
			if (token === "--max") maxOwn = n;
		} else if (token === "--role") {
			const id = String(args[++i] || "").match(/\d{17,20}/)?.[0];
			if (!id) return { error: "role" };
			roleId = id;
		} else {
			nameParts.push(token);
		}
	}

	const name = normalizeName(nameParts.join(" "));
	if (!name) return { error: "name" };
	if (sellPrice === undefined) sellPrice = price < 2 ? null : Math.floor(price / 2);
	return {
		name,
		nameKey: nameKey(name),
		price,
		sellPrice,
		stock: stock ?? null,
		maxOwn: maxOwn ?? null,
		roleId: roleId ?? null,
	};
}

function parseItemArgs(args) {
	if (!args?.length) return { error: "usage" };
	let quantity = 1;
	let nameArgs = args;
	if (/^\d+$/.test(args[0]) && args.length > 1) {
		quantity = parseQuantity(args[0]);
		nameArgs = args.slice(1);
	}
	const name = normalizeName(nameArgs.join(" "));
	if (!name || quantity == null) return { error: "usage" };
	return { name, nameKey: nameKey(name), quantity };
}

async function findItem(prisma, guildId, key) {
	return prisma.shopItem.findUnique({
		where: { guildId_nameKey: { guildId, nameKey: key } },
	});
}

async function ownedQuantity(prisma, guildId, userId, itemId) {
	const stack = await prisma.inventoryStack.findUnique({
		where: { guildId_userId_itemId: { guildId, userId, itemId } },
	});
	return stack?.quantity || 0;
}

async function buyItem(prisma, _economy, { guildId, userId, item, quantity }) {
	const costGuess = (item.price || 0) * quantity;
	try {
		return await prisma.$transaction(async (tx) => {
			const fresh = await tx.shopItem.findUnique({ where: { id: item.id } });
			await tx.guildEconomyUser.upsert({
				where: { guildId_userId: { guildId, userId } },
				create: { guildId, userId },
				update: {},
			});
			const user = await tx.guildEconomyUser.findUnique({
				where: { guildId_userId: { guildId, userId } },
			});
			const stack = await tx.inventoryStack.findUnique({
				where: { guildId_userId_itemId: { guildId, userId, itemId: item.id } },
			});
			const plan = planPurchase({
				item: fresh,
				balance: user?.balance || 0,
				owned: stack?.quantity || 0,
				quantity,
			});
			if (!plan.ok) return plan;

			if (fresh.stock != null) {
				const updated = await tx.shopItem.updateMany({
					where: { id: fresh.id, enabled: true, stock: { gte: quantity } },
					data: { stock: { decrement: quantity } },
				});
				if (updated.count !== 1) return { ok: false, error: "stock", stock: fresh.stock };
			}

			if (plan.cost > 0) {
				const paid = await tx.guildEconomyUser.updateMany({
					where: { guildId, userId, balance: { gte: plan.cost } },
					data: {
						balance: { decrement: plan.cost },
						totalSpent: { increment: plan.cost },
					},
				});
				if (paid.count !== 1) throw new Error("Insufficient balance");
				const after = await tx.guildEconomyUser.findUnique({
					where: { guildId_userId: { guildId, userId } },
				});
				await tx.guildEconomyTransaction.create({
					data: {
						guildId,
						userId,
						type: "shop_buy",
						amount: -plan.cost,
						balanceAfter: after.balance,
						description: `Bought ${quantity} ${fresh.name}`,
					},
				});
			}

			const saved = await tx.inventoryStack.upsert({
				where: { guildId_userId_itemId: { guildId, userId, itemId: fresh.id } },
				create: { guildId, userId, itemId: fresh.id, quantity },
				update: { quantity: { increment: quantity } },
			});
			if (fresh.maxOwn != null && saved.quantity > fresh.maxOwn) {
				throw new Error("limit");
			}
			return { ...plan, ok: true, item: fresh };
		});
	} catch (err) {
		if (err.message === "Insufficient balance") {
			return { ok: false, error: "broke", cost: costGuess };
		}
		if (err.message === "limit") {
			return { ok: false, error: "limit", maxOwn: item.maxOwn };
		}
		throw err;
	}
}

async function sellItem(prisma, _economy, { guildId, userId, item, quantity }) {
	return prisma.$transaction(async (tx) => {
			const stack = await tx.inventoryStack.findUnique({
				where: { guildId_userId_itemId: { guildId, userId, itemId: item.id } },
			});
			const plan = planSale({ item, owned: stack?.quantity || 0, quantity });
			if (!plan.ok) return plan;

			const taken = await tx.inventoryStack.updateMany({
				where: {
					guildId,
					userId,
					itemId: item.id,
					quantity: { gte: quantity },
				},
				data: { quantity: { decrement: quantity } },
			});
			if (taken.count !== 1) return { ok: false, error: "not_enough", owned: stack?.quantity || 0 };

			const leftRow = await tx.inventoryStack.findUnique({
				where: { guildId_userId_itemId: { guildId, userId, itemId: item.id } },
			});
			if (leftRow && leftRow.quantity <= 0) {
				await tx.inventoryStack.delete({
					where: { guildId_userId_itemId: { guildId, userId, itemId: item.id } },
				});
			}

			if (plan.payout > 0) {
				await tx.guildEconomyUser.upsert({
					where: { guildId_userId: { guildId, userId } },
					create: { guildId, userId, balance: plan.payout, totalEarned: plan.payout },
					update: {
						balance: { increment: plan.payout },
						totalEarned: { increment: plan.payout },
					},
				});
				const after = await tx.guildEconomyUser.findUnique({
					where: { guildId_userId: { guildId, userId } },
				});
				await tx.guildEconomyTransaction.create({
					data: {
						guildId,
						userId,
						type: "shop_sell",
						amount: plan.payout,
						balanceAfter: after.balance,
						description: `Sold ${quantity} ${item.name}`,
					},
				});
			}

			if (item.stock != null) {
				await tx.shopItem.updateMany({
					where: { id: item.id },
					data: { stock: { increment: quantity } },
				});
			}
			return { ...plan, ok: true, left: Math.max(0, leftRow?.quantity || 0) };
	});
}

async function consumeItem(prisma, { guildId, userId, item, quantity = 1 }) {
	return prisma.$transaction(async (tx) => {
		const taken = await tx.inventoryStack.updateMany({
			where: { guildId, userId, itemId: item.id, quantity: { gte: quantity } },
			data: { quantity: { decrement: quantity } },
		});
		if (taken.count !== 1) return { ok: false, error: "not_enough", owned: 0 };
		const leftRow = await tx.inventoryStack.findUnique({
			where: { guildId_userId_itemId: { guildId, userId, itemId: item.id } },
		});
		if (leftRow && leftRow.quantity <= 0) {
			await tx.inventoryStack.delete({
				where: { guildId_userId_itemId: { guildId, userId, itemId: item.id } },
			});
		}
		return { ok: true, left: leftRow?.quantity || 0, roleId: item.roleId || null };
	});
}

async function restoreItem(prisma, { guildId, userId, itemId, quantity }) {
	return prisma.inventoryStack.upsert({
		where: { guildId_userId_itemId: { guildId, userId, itemId } },
		create: { guildId, userId, itemId, quantity },
		update: { quantity: { increment: quantity } },
	});
}

module.exports = {
	MAX_QTY,
	normalizeName,
	nameKey,
	parseQuantity,
	planPurchase,
	planSale,
	parseShopAdd,
	parseItemArgs,
	findItem,
	ownedQuantity,
	buyItem,
	sellItem,
	consumeItem,
	restoreItem,
};
