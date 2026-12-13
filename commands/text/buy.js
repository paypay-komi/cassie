const db = require("../../db");
const { say, ERR, OK } = require("../../lib/v2Panel");
const { requireEconomy, coin } = require("../../lib/economyGate");
const shop = require("../../lib/shop");

module.exports = {
	commandId: "17e7ca07-499b-40a3-b79b-4533fc697735",
	name: "buy",
	description: "Buy an item from the server shop.",
	slash: false,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message, args) {
		const config = await requireEconomy(message);
		if (!config) return;
		const parsed = shop.parseItemArgs(args);
		if (parsed.error) return message.reply(say("Usage: `buy <item>` or `buy <amount> <item>`.", ERR));
		const item = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!item || !item.enabled) return message.reply(say("That item is not for sale.", ERR));
		const result = await shop.buyItem(db.prisma, message.client.db.economy, {
			guildId: message.guildId,
			userId: message.author.id,
			item,
			quantity: parsed.quantity,
		});
		if (!result.ok && result.error === "broke") {
			return message.reply(say(`You need ${coin(config, result.cost)} for that.`, ERR));
		}
		if (!result.ok && result.error === "stock") {
			return message.reply(say(`Only ${result.stock ?? 0} left in stock.`, ERR));
		}
		if (!result.ok && result.error === "limit") {
			return message.reply(say(`You can only hold ${result.maxOwn} of those.`, ERR));
		}
		if (!result.ok) return message.reply(say("That purchase didn't go through.", ERR));
		return message.reply(say(`Bought **${parsed.quantity} ${item.name}** for ${coin(config, result.cost)}. It's in your inventory.`, OK));
	},
};
