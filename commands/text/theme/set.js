const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { setGuildTheme } = require("../../../lib/themes");

module.exports = {
	commandId: "00e3388a-7ef6-41d9-b6f0-70f8d5285d88",
	name: "set",
	parent: "theme",
	description: "Set the server's theme pack",
	usage: "theme set <pack>",
	aliases: ["use", "select"],
	dmUse: false,
	guildUse: true,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const packId = String(args[0] || "").toLowerCase();
		if (!packId) {
			return message.reply(
				buildMessage("Provide a theme pack. Use `theme list` to see the options."),
			);
		}

		try {
			const pack = await setGuildTheme(
				message.client.db.prisma,
				message.guild.id,
				packId,
			);
			return message.reply(
				buildMessage(`Theme set to **${pack.name}**.`, 0x57f287),
			);
		} catch {
			return message.reply(
				buildMessage(
					"That theme pack is not available. Use `theme list` to see the options.",
				),
			);
		}
	},
};
