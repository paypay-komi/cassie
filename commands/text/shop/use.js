const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const shop = require("../../../lib/shop");
const { banText } = require("../../../lib/econ/shopGate");

module.exports = {
	commandId: "ee534845-c684-4841-866c-508dc22c2590",
	name: "use",
	parent: "shop",
	description: "Use one item from your inventory.",
	usage: "shop use <item>",
	slash: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageRoles],

	async execute(message, args) {
		const banned = await banText(db.prisma, message.guildId, message.author.id);
		if (banned) return message.reply(buildMessage(banned));
		const parsed = shop.parseItemArgs(args);
		if (parsed.error || parsed.quantity !== 1) {
			return message.reply(buildMessage("Usage: `c.shop use <item>`. One at a time."));
		}
		const item = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!item) return message.reply(buildMessage("That item is not from this server's shop."));
		if (item.roleId && message.member.roles.cache.has(item.roleId)) {
			return message.reply(buildMessage("You already have the role that item gives."));
		}
		const spent = await shop.consumeItem(db.prisma, {
			guildId: message.guildId,
			userId: message.author.id,
			item,
			quantity: 1,
		});
		if (!spent.ok) return message.reply(buildMessage("You don't have that item."));

		if (!item.roleId) {
			const note = item.description ? `\n${item.description}` : "";
			return message.reply(buildMessage(`You used **${item.name}**.${note}`, 0x57f287));
		}

		const role = message.guild.roles.cache.get(item.roleId);
		const me = message.guild.members.me;
		const canGrant = role && me && role.position < me.roles.highest.position;
		if (!canGrant) {
			await shop.restoreItem(db.prisma, {
				guildId: message.guildId,
				userId: message.author.id,
				itemId: item.id,
				quantity: 1,
			});
			return message.reply(buildMessage("I couldn't give that role, so the item is still in your bag. Move my role above it."));
		}
		const granted = await message.member.roles.add(role).then(() => true).catch(() => false);
		if (!granted) {
			await shop.restoreItem(db.prisma, {
				guildId: message.guildId,
				userId: message.author.id,
				itemId: item.id,
				quantity: 1,
			});
			return message.reply(buildMessage("I couldn't give that role, so the item is still in your bag."));
		}
		return message.reply(buildMessage(`Used **${item.name}** and received ${role}.`, 0x57f287));
	},
};
