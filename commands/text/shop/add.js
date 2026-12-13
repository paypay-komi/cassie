const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { say, ERR, OK } = require("../../../lib/v2Panel");
const { requireEconomy, coin } = require("../../../lib/economyGate");
const shop = require("../../../lib/shop");

module.exports = {
	commandId: "9a8bd1e0-a6d5-41d7-895f-2516aebc49a8",
	name: "add",
	parent: "shop",
	description: "Add or replace a shop item.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const config = await requireEconomy(message);
		if (!config) return;
		const parsed = shop.parseShopAdd(args);
		if (parsed.error === "price") return message.reply(say("Start with a price, like `shop add 100 cookie`.", ERR));
		if (parsed.error === "role") return message.reply(say("`--role` needs a role mention.", ERR));
		if (parsed.error === "flag") return message.reply(say("A flag was missing a whole number.", ERR));
		if (parsed.error) {
			return message.reply(say("Usage: `shop add <price> <name> [--sell n] [--stock n] [--max n] [--role @role]`\n`--sell 0` means it cannot be sold back.", ERR));
		}
		if (parsed.roleId) {
			const role = message.guild.roles.cache.get(parsed.roleId);
			const me = message.guild.members.me;
			if (!role) return message.reply(say("I can't find that role.", ERR));
			if (role.position >= me.roles.highest.position) {
				return message.reply(say("Move my role above that one before I offer it.", ERR));
			}
		}
		const count = await db.prisma.shopItem.count({ where: { guildId: message.guildId } });
		const existing = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!existing && count >= 40) {
			return message.reply(say("This server already has 40 shop items.", ERR));
		}
		await db.prisma.shopItem.upsert({
			where: { guildId_nameKey: { guildId: message.guildId, nameKey: parsed.nameKey } },
			create: { guildId: message.guildId, ...parsed, description: "" },
			update: {
				name: parsed.name,
				price: parsed.price,
				sellPrice: parsed.sellPrice,
				stock: parsed.stock,
				maxOwn: parsed.maxOwn,
				roleId: parsed.roleId,
				enabled: true,
			},
		});
		const sell = parsed.sellPrice == null ? "It cannot be sold back." : `Sell price ${coin(config, parsed.sellPrice)}.`;
		return message.reply(say(`**${parsed.name}** is in the shop for ${coin(config, parsed.price)}. ${sell}`, OK));
	},
};
