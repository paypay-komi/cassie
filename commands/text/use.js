const db = require("../../db");
const { say, ERR, OK } = require("../../lib/v2Panel");
const shop = require("../../lib/shop");

module.exports = {
	commandId: "ee534845-c684-4841-866c-508dc22c2590",
	name: "use",
	description: "Use an item from your inventory.",
	slash: false,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message, args) {
		const parsed = shop.parseItemArgs(args);
		if (parsed.error || parsed.quantity !== 1) {
			return message.reply(say("Usage: `use <item>`. One at a time.", ERR));
		}
		const item = await shop.findItem(db.prisma, message.guildId, parsed.nameKey);
		if (!item) return message.reply(say("That item is not from this server's shop.", ERR));
		if (item.roleId && message.member.roles.cache.has(item.roleId)) {
			return message.reply(say("You already have the role that item gives.", ERR));
		}
		const spent = await shop.consumeItem(db.prisma, {
			guildId: message.guildId,
			userId: message.author.id,
			item,
			quantity: 1,
		});
		if (!spent.ok) return message.reply(say("You don't have that item.", ERR));

		if (item.roleId) {
			const role = message.guild.roles.cache.get(item.roleId);
			const me = message.guild.members.me;
			if (!role || role.position >= me.roles.highest.position) {
				await shop.restoreItem(db.prisma, {
					guildId: message.guildId,
					userId: message.author.id,
					itemId: item.id,
					quantity: 1,
				});
				return message.reply(say("I couldn't give that role, so the item is still in your bag.", ERR));
			}
			const granted = await message.member.roles.add(role).then(() => true).catch(() => false);
			if (!granted) {
				await shop.restoreItem(db.prisma, {
					guildId: message.guildId,
					userId: message.author.id,
					itemId: item.id,
					quantity: 1,
				});
				return message.reply(say("I couldn't give that role, so the item is still in your bag.", ERR));
			}
			return message.reply(say(`Used **${item.name}** and received ${role}.`, OK));
		}

		const note = item.description ? `\n${item.description}` : "";
		return message.reply(say(`You used **${item.name}**.${note}`, OK));
	},
};
