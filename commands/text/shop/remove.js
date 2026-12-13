const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const shop = require("../../../lib/shop");

module.exports = {
	commandId: "b064e620-8b47-40db-b003-8a05c937d4e8",
	name: "remove",
	parent: "shop",
	description: "Remove an item from the shop.",
	aliases: ["delete"],
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const name = shop.normalizeName(args.join(" "));
		if (!name) return message.reply(buildMessage("Name the item to remove."));
		const item = await shop.findItem(db.prisma, message.guildId, shop.nameKey(name));
		if (!item) return message.reply(buildMessage("That item is not in the shop."));
		await db.prisma.shopItem.delete({ where: { id: item.id } });
		return message.reply(buildMessage(`Removed **${item.name}** from the shop. Inventories of it were cleared.`));
	},
};
