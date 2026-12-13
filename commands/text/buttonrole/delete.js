const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");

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
		if (!token) return message.reply(buildMessage("Give the menu's message id or link."));
		const panel = await db.prisma.buttonRolePanel.findFirst({
			where: { guildId: message.guildId, OR: [{ messageId: token }, { id: args[0] }] },
		});
		if (!panel) return message.reply(buildMessage("I couldn't find that menu."));
		await db.prisma.buttonRolePanel.delete({ where: { id: panel.id } });
		const channel = message.guild.channels.cache.get(panel.channelId);
		const msg = await channel?.messages?.fetch(panel.messageId).catch(() => null);
		if (msg) await msg.delete().catch(() => {});
		return message.reply(buildMessage("Role menu deleted."));
	},
};
