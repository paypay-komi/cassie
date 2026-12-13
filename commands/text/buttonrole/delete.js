const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { say, ERR, OK } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "356849c6-ee15-4cd2-81ff-c08337019d1d",
	name: "delete",
	parent: "buttonrole",
	aliases: ["remove"],
	description: "Delete a button role menu by its message id.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const token = (args[0] || "").match(/\d{17,20}/)?.[0];
		if (!token) return message.reply(say("Give the menu's message id or link.", ERR));
		const panel = await db.prisma.buttonRolePanel.findFirst({
			where: { guildId: message.guildId, OR: [{ messageId: token }, { id: args[0] }] },
		});
		if (!panel) return message.reply(say("I couldn't find that menu.", ERR));
		await db.prisma.buttonRolePanel.delete({ where: { id: panel.id } });
		const channel = message.guild.channels.cache.get(panel.channelId);
		const msg = await channel?.messages?.fetch(panel.messageId).catch(() => null);
		if (msg) await msg.delete().catch(() => {});
		return message.reply(say("Role menu deleted.", OK));
	},
};
