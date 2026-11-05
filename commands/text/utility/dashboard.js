// AI-assisted: render the dashboard link as a Components V2 card.
const {
	PermissionsBitField,
	ContainerBuilder,
	TextDisplayBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	SectionBuilder,
	ThumbnailBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} = require("discord.js");

module.exports = {
	commandId: "372a9454-995f-4234-8d51-569e405b1eb3",
	name: "dashboard",
	description: "Open the server dashboard.",
	aliases: ["config", "settings"],
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot information and configuration.",
		order: 10,
	},
	/**
	 * @param {import("discord.js").Message} message
	 */
	async execute(message) {
		const url = `https://nekomi.tailef6033.ts.net/guild/${message.guildId}`;
		const icon =
			message.guild.iconURL({ size: 256 }) ||
			message.client.user.displayAvatarURL({ size: 256 });

		const container = new ContainerBuilder()
			.setAccentColor(0x5865f2)
			.addSectionComponents(
				new SectionBuilder()
					.addTextDisplayComponents(
						new TextDisplayBuilder().setContent(
							`## Cassie Dashboard\nManage **${message.guild.name}** from the web dashboard.`,
						),
					)
					.setThumbnailAccessory(
						new ThumbnailBuilder().setURL(icon),
					),
			)
			.addSeparatorComponents(
				new SeparatorBuilder()
					.setSpacing(SeparatorSpacingSize.Small)
					.setDivider(true),
			)
			.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					"**Configure**\n- Command permissions and overrides\n- Automod, antinuke, and antiraid\n- Tags, levels, counting, and echo chambers\n- Welcome, boosts, invites, and moderation",
				),
			)
			.addActionRowComponents(
				new ActionRowBuilder().addComponents(
					new ButtonBuilder()
						.setStyle(ButtonStyle.Link)
						.setURL(url)
						.setLabel("Open Dashboard"),
				),
			)
			.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					"-# You need **Manage Server** to access this dashboard.",
				),
			);

		await message.reply({
			components: [container],
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: [] },
		});
	},
};
