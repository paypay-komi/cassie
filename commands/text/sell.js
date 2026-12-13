const db = require("../../db");
const { say, ERR, OK } = require("../../lib/v2Panel");
const { requireEconomy, coin } = require("../../lib/economyGate");
const shop = require("../../lib/shop");

module.exports = {
	commandId: "e993448c-3dc3-4e35-8db4-d1946365d227",
	name: "sell",
	description: "Sell a shop item back from your inventory.",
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
		if (parsed.error) return message.reply(say("Usage: `sell <item>` or `sell <amount> <item>`.", ERR));
		const item = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!item) return message.reply(say("That item is not in this server's shop.", ERR));
		const result = await shop.sellItem(db.prisma, message.client.db.economy, {
			guildId: message.guildId,
			userId: message.author.id,
			item,
			quantity: parsed.quantity,
		});
		if (!result.ok && result.error === "unsellable") {
			return message.reply(say("That item cannot be sold back.", ERR));
		}
		if (!result.ok && result.error === "not_enough") {
			return message.reply(say(`You only have ${result.owned}.`, ERR));
		}
		if (!result.ok) return message.reply(say("That sale didn't go through.", ERR));
		return message.reply(say(`Sold **${parsed.quantity} ${item.name}** for ${coin(config, result.payout)}.`, OK));
	},
};
