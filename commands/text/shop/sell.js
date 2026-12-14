const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const shop = require("../../../lib/shop");
const { banText } = require("../../../lib/econ/shopGate");

module.exports = {
	commandId: "e993448c-3dc3-4e35-8db4-d1946365d227",
	name: "sell",
	parent: "shop",
	description: "Sell a shop item back from your inventory.",
	usage: "shop sell [amount] <item>",
	slash: false,

	async execute(message, args) {
		const theme = (key, vars) =>
			renderGuildThemeMessage(message.client.db.prisma, message.guildId, key, vars);
		const config = await message.client.db.economy.getConfig(message.guildId);
		if (!config.enabled) {
			return message.reply(buildMessage(await theme("economyDisabled")));
		}
		const banned = await banText(db.prisma, message.guildId, message.author.id);
		if (banned) return message.reply(buildMessage(banned));
		const parsed = shop.parseItemArgs(args);
		if (parsed.error) return message.reply(buildMessage(await theme("shopSellUsage")));
		const item = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!item) return message.reply(buildMessage(await theme("shopNotForSale")));
		const result = await shop.sellItem(db.prisma, null, {
			guildId: message.guildId,
			userId: message.author.id,
			item,
			quantity: parsed.quantity,
		});
		const currency = (amount) =>
			amount === 1 ? config.currencyName : config.currencyNamePlural;
		if (!result.ok && result.error === "unsellable") {
			return message.reply(buildMessage(await theme("shopUnsellable")));
		}
		if (!result.ok && result.error === "not_enough") {
			return message.reply(buildMessage(await theme("shopNotEnough", { owned: result.owned })));
		}
		if (!result.ok) return message.reply(buildMessage(await theme("shopNotForSale")));
		return message.reply(buildMessage(await theme("shopSold", {
			quantity: parsed.quantity,
			item: item.name,
			symbol: config.currencySymbol,
			amount: result.payout.toLocaleString(),
			currency: currency(result.payout),
		}), 0x57f287));
	},
};
