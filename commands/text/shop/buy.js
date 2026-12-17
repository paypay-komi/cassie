const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const shop = require("../../../lib/shop");
const { banText } = require("../../../lib/econ/shopGate");

module.exports = {
	commandId: "17e7ca07-499b-40a3-b79b-4533fc697735",
	name: "buy",
	parent: "shop",
	description: "Buy an item from the server shop.",
	usage: "shop buy [amount] <item>",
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
		if (parsed.error) return message.reply(buildMessage(await theme("shopBuyUsage")));
		const item = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!item || !item.enabled) {
			return message.reply(buildMessage(await theme("shopNotForSale")));
		}
		const result = await shop.buyItem(db.prisma, message.client.db.economy, {
			guildId: message.guildId,
			userId: message.author.id,
			item,
			quantity: parsed.quantity,
		});
		const currency = (amount) =>
			amount === 1 ? config.currencyName : config.currencyNamePlural;
		if (!result.ok && result.error === "broke") {
			return message.reply(buildMessage(await theme("shopBroke", {
				symbol: config.currencySymbol,
				amount: (result.cost || 0).toLocaleString(),
				currency: currency(result.cost || 0),
			})));
		}
		if (!result.ok && result.error === "stock") {
			return message.reply(buildMessage(await theme("shopStock", { stock: result.stock ?? 0 })));
		}
		if (!result.ok && result.error === "limit") {
			return message.reply(buildMessage(await theme("shopLimit", { max: result.maxOwn })));
		}
		if (!result.ok) return message.reply(buildMessage(await theme("shopNotForSale")));
		return message.reply(buildMessage(await theme("shopBought", {
			quantity: parsed.quantity,
			item: item.name,
			symbol: config.currencySymbol,
			amount: result.cost.toLocaleString(),
			currency: currency(result.cost),
		}), 0x57f287));
	},
};
