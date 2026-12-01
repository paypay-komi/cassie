const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const sticky = require("../../../lib/sticky");

module.exports = {
	commandId: "235253a5-a7a4-4adb-963e-d4c956c64400",
	name: "remove",
	description: "Remove the sticky message from a channel",
	usage: "sticky remove <#channel>",
	aliases: ["delete", "clear"],
	parent: "sticky",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageMessages],

	async execute(message) {
		const client = message.client;
		const guild = message.guild;
		const channel = message.mentions.channels.first();
		if (!channel) {
			return message.reply(
				buildMessage("Mention a channel: `sticky remove #channel`."),
			);
		}

		const existing = await db.prisma.stickyMessage.findFirst({
			where: { guildId: guild.id, channelId: channel.id },
		});
		if (!existing) {
			return message.reply(buildMessage("That channel has no sticky message."));
		}

		await sticky.deleteLast(client, existing).catch(() => {});
		await sticky.removeAssets(existing.id).catch(() => {});
		await db.prisma.stickyMessage.deleteMany({
			where: { guildId: guild.id, channelId: channel.id },
		});
		sticky.invalidateChannel(channel.id);

		return message.reply(
			buildMessage(`Sticky message removed from ${channel}.`, 0x57f287),
		);
	},
};
