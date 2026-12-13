const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { say, ERR, OK } = require("../../../lib/v2Panel");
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
		if (!name) return message.reply(say("Name the item to remove.", ERR));
		const item = await shop.findItem(db.prisma, message.guildId, shop.nameKey(name));
		if (!item) return message.reply(say("That item is not in the shop.", ERR));
		await db.prisma.shopItem.delete({ where: { id: item.id } });
		return message.reply(say(`Removed **${item.name}** from the shop. Inventories of it were cleared.`, OK));
	},
};
