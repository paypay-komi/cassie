const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
} = require("discord.js");
const { renderGuildThemeMessage } = require("../../../lib/themes");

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
	commandId: "acd9cf91-fe8b-4f1f-9f27-e4508a262709",
	name: "work",
	description: "Work to earn some coins. Build a streak for bonuses.",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message) {
		const econ = message.client.db.economy;
		const config = await econ.getConfig(message.guildId);
		if (!config.enabled) {
			return message.reply(
				v2(
					await renderGuildThemeMessage(
						message.client.db.prisma,
						message.guildId,
						"economyDisabled",
					),
				),
			);
		}

		const check = await econ.canWork(message.guildId, message.author.id);
		if (!check.canWork) {
			return message.reply(
				v2(
					await renderGuildThemeMessage(
						message.client.db.prisma,
						message.guildId,
						"economyWorkCooldown",
						{
							time: `<t:${Math.floor(check.cooldownEnd.getTime() / 1000)}:R>`,
						},
					),
				),
			);
		}

		const result = await econ.doWork(message.guildId, message.author.id);
		const name =
			result.amount === 1
				? config.currencyName
				: config.currencyNamePlural;
		const sym = config.currencySymbol;

		const next = `<t:${Math.floor(result.cooldownEnd.getTime() / 1000)}:R>`;
		const streak =
			result.streak > 1
				? await renderGuildThemeMessage(
						message.client.db.prisma,
						message.guildId,
						"economyWorkStreak",
						{ streak: result.streak, bonus: result.bonus },
					)
				: "";
		const text = await renderGuildThemeMessage(
			message.client.db.prisma,
			message.guildId,
			"economyWorkSuccess",
			{
				symbol: sym,
				amount: result.amount.toLocaleString(),
				currency: name,
				next,
				streak,
			},
		);

		message.reply(v2(text));
	},
};
