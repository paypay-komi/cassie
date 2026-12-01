const { renderGuildThemeMessage } = require("../../lib/themes");

module.exports = {
	commandId: "dee62729-ab2c-4732-802f-592322dd1578",
	name: "economy",
	aliases: ["eco"],
	description: "Economy system admin commands.",
	category: {
		name: "Moderation",
		emoji: "🛡️",
		description: "Server management and administration.",
		order: 20,
	},

	async execute(message) {
		const prefix = (await message.client.db.guild.getPrefix(message.guildId)) || "c.";
		const available = ["config", "balance", "reset"];
		message.reply(
			await renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				"economyHelp",
				{
					subcommands: `${prefix}economy ${available.join(`\`, \`${prefix}economy `)}`,
				},
			),
		);
	},
};
