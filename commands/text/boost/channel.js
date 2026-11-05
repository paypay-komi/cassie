const { PermissionsBitField } = require("discord.js");
const {
	getConfig,
	updateConfig,
} = require("../../../lib/boost/config");
const {
	reply,
	ok,
	fail,
	resolveChannel,
	channelLabel,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "3c4d5e6f-7a8b-4c3d-9e4f-5a6b7c8d9e0f",
	name: "channel",
	description: "Set the boost notification or admin channel",
	aliases: ["chan"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const first = String(args[0] || "").toLowerCase();
			const admin = first === "admin";
			const target = admin ? args[1] : args[0];

			if (!target) {
				const config = await getConfig(prisma, guild.id);
				return reply(
					message,
					[
						"## Boost Channels",
						`**Notification channel:** ${channelLabel(guild, config.channelId)}`,
						`**Admin channel:** ${channelLabel(guild, config.adminChannelId)}`,
						"",
						"-# Set with `c.boost channel #channel` or `c.boost channel admin #channel`. Use `none` to clear.",
					].join("\n"),
					0xf47fff,
				);
			}

			let channel = null;
			if (target.toLowerCase() !== "none") {
				channel = await resolveChannel(guild, target);
				if (!channel || !channel.isTextBased()) {
					return fail(
						message,
						"## Invalid Channel\nMention a text channel or use `none`.",
					);
				}
			}

			await updateConfig(prisma, guild.id, {
				[admin ? "adminChannelId" : "channelId"]: channel?.id || null,
			});
			return ok(
				message,
				`## Channel Updated\n**${admin ? "Admin" : "Notification"} channel** is now ${channel ? `${channel}` : "not set"}.`,
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
