const {
	PermissionsBitField,
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
} = require("discord.js");
const { renderGuildThemeMessage } = require("../../../../lib/themes");

function v2(text) {
	return {
		components: [
			new ContainerBuilder().addTextDisplayComponents(
				new TextDisplayBuilder().setContent(text),
			),
		],
		flags: MessageFlags.IsComponentsV2,
	};
}

module.exports = {
	commandId: "2349ac7a-dbae-4eb1-b9da-11c02d0c0bbf",
	name: "reset",
	parent: "economy",
	description: "Wipe all economy data for this guild (admin only).",
	requiredUserPermissions: [PermissionsBitField.Flags.Administrator],

	async execute(message, args) {
		const confirm = args[0];
		const theme = (key) =>
			renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				key,
			);
		if (confirm !== "--confirm") {
			return message.reply(
				v2(await theme("economyAdminResetWarning")),
			);
		}

		await message.client.db.economy.resetGuild(message.guildId);
		message.reply(v2(await theme("economyAdminResetDone")));
	},
};
