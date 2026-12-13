const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "8b04b513-4b5c-4a10-ba26-415401f8f2e0",
	name: "inventory",
	aliases: ["inv", "bag"],
	parent: "shop",
	description: "Show the shop items you are holding.",
	usage: "shop inventory [@user]",
	slash: false,

	async execute(message) {
		const target = message.mentions.users.first() || message.author;
		const stacks = await db.prisma.inventoryStack.findMany({
			where: { guildId: message.guildId, userId: target.id, quantity: { gt: 0 } },
			include: { item: true },
			orderBy: { item: { name: "asc" } },
			take: 25,
		});
		if (!stacks.length) {
			return message.reply(buildMessage(target.id === message.author.id
				? "Your inventory is empty. See `c.shop` for what's for sale."
				: "Their inventory is empty."));
		}
		const lines = ["## Inventory", ...stacks.map((stack) => `**${stack.quantity}×** ${stack.item.name}`)];
		lines.push("\nUse one with `c.shop use <item>`.");
		return message.reply(buildMessage(lines.join("\n")));
	},
};
