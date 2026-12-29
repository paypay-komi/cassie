const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const sticky = require("../../../lib/sticky");

module.exports = {
	commandId: "57e2d29e-e5ca-43dd-98f8-e3c58a75df3e",
	name: "set",
	description: "Set or update the sticky message in a channel",
	usage: "sticky set <#channel> <text>",
	parent: "sticky",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageMessages],

	async execute(message, args) {
		const client = message.client;
		const guild = message.guild;
		const channel = message.mentions.channels.first();
		if (!channel) {
			return message.reply(
				buildMessage("Mention a channel: `sticky set #channel <text>`."),
			);
		}
		const text = args
			.filter((a) => !a.startsWith("<#"))
			.join(" ")
			.trim();
		if (!text) {
			return message.reply(buildMessage("Provide the sticky text."));
		}
		// Sticky text is posted as plain message content, which Discord caps at 2000.
		if (text.length > 2000) {
			return message.reply(buildMessage("Sticky text must be 2000 characters or fewer."));
		}

		const row = await db.prisma.stickyMessage.upsert({
			where: { guildId_channelId: { guildId: guild.id, channelId: channel.id } },
			create: {
				guildId: guild.id,
				channelId: channel.id,
				content: text,
			},
			update: { content: text },
		});
		sticky.invalidateChannel(channel.id);
		const sent = await sticky.refresh(client, row).catch(() => null);
		if (!row.enabled) {
			return message.reply(buildMessage(`Sticky text saved in ${channel}, but this sticky is disabled.`));
		}
		if (!sent) {
			return message.reply(buildMessage(`Sticky text saved in ${channel}, but I couldn't post it there.`));
		}

		return message.reply(
			buildMessage(`Sticky message set in ${channel}.`, 0x57f287),
		);
	},
};
