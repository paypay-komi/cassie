const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
	TimestampStyles,
	time,
} = require("discord.js");
const { renderGuildThemeMessage } = require("../../../lib/themes");

module.exports = {
	commandId: "b08aa355-54ef-4226-8ff3-476a60627380",
	name: "daily",
	description: "Claim your daily reward. Streaks increase the payout.",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message) {
		const econ = message.client.db.economy;
		const settings = await econ.getConfig(message.guildId);
		if (!settings.enabled) {
			const text = await renderGuildThemeMessage(message.client.db.prisma, message.guildId, "economyDisabled");
			return message.reply({
				components: [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(text))],
				flags: MessageFlags.IsComponentsV2,
			});
		}
		const result = await econ.claimDaily(
			message.guildId,
			message.author.id,
		);
		const config = await econ.getConfig(message.guildId);

		const name =
			result.amount === 1
				? config.currencyName
				: config.currencyNamePlural;
		const sym = config.currencySymbol;

		let text;
		if (result.success) {
			const streak =
				result.streak > 1
					? await renderGuildThemeMessage(
							message.client.db.prisma,
							message.guildId,
							"economyDailyStreak",
							{ streak: result.streak },
						)
					: "";
			text = await renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				"economyDailySuccess",
				{
					symbol: sym,
					amount: result.amount.toLocaleString(),
					currency: name,
					streak,
				},
			);
		} else {
			text = await renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				"economyDailyCooldown",
				{
					time: time(result.next, TimestampStyles.RelativeTime),
					exact: time(result.next, TimestampStyles.ShortDateTime),
				},
			);
		}

		const container = new ContainerBuilder().addTextDisplayComponents(
			new TextDisplayBuilder().setContent(text),
		);

		message.reply({
			components: [container],
			flags: MessageFlags.IsComponentsV2,
		});
	},
};
