const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");
const shop = require("../../../lib/shop");

function coin(config, amount) {
	const label = Math.abs(amount) === 1 ? config.currencyName : config.currencyNamePlural;
	return `${config.currencySymbol} ${amount.toLocaleString()} ${label}`;
}

module.exports = {
	commandId: "9a8bd1e0-a6d5-41d7-895f-2516aebc49a8",
	name: "add",
	parent: "shop",
	description: "Add or replace a shop item.",
	usage: "shop add <price> <name> [--sell n] [--stock n] [--max n] [--role @role]",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const config = await message.client.db.economy.getConfig(message.guildId);
		if (!config.enabled) {
			return message.reply(buildMessage(await renderGuildThemeMessage(
				message.client.db.prisma, message.guildId, "economyDisabled",
			)));
		}
		const parsed = shop.parseShopAdd(args);
		if (parsed.error === "price") return message.reply(buildMessage("Start with a price, like `c.shop add 100 cookie`."));
		if (parsed.error === "role") return message.reply(buildMessage("`--role` needs a role mention."));
		if (parsed.error === "flag") return message.reply(buildMessage("A flag was missing a whole number."));
		if (parsed.error) {
			return message.reply(buildMessage(await renderGuildThemeMessage(
				message.client.db.prisma, message.guildId, "shopAddUsage",
			)));
		}
		if (parsed.roleId) {
			const role = message.guild.roles.cache.get(parsed.roleId);
			const me = message.guild.members.me;
			if (!role) return message.reply(buildMessage("I can't find that role."));
			if (role.position >= me.roles.highest.position) {
				return message.reply(buildMessage("Move my role above that one before I offer it."));
			}
		}
		const count = await db.prisma.shopItem.count({ where: { guildId: message.guildId } });
		const existing = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!existing && count >= 40) {
			return message.reply(buildMessage("This server already has 40 shop items."));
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
		return message.reply(buildMessage(`**${parsed.name}** is in the shop for ${coin(config, parsed.price)}. ${sell}`));
	},
};
