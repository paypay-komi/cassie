const db = require("../../db");
const { say } = require("../../lib/v2Panel");

module.exports = {
	commandId: "8b04b513-4b5c-4a10-ba26-415401f8f2e0",
	name: "inventory",
	aliases: ["inv", "bag"],
	description: "Show the shop items you are holding.",
	slash: false,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message) {
		const target = message.mentions.users.first() || message.author;
		const stacks = await db.prisma.inventoryStack.findMany({
			where: { guildId: message.guildId, userId: target.id, quantity: { gt: 0 } },
			include: { item: true },
			orderBy: { item: { name: "asc" } },
		});
		if (!stacks.length) {
			return message.reply(say(target.id === message.author.id
				? "Your inventory is empty."
				: "Their inventory is empty."));
		}
		const lines = [`## Inventory`, ...stacks.map((stack) => `**${stack.quantity}×** ${stack.item.name}`)];
		lines.push("\nUse something with `use <item>`.");
		return message.reply(say(lines.join("\n")));
	},
};
