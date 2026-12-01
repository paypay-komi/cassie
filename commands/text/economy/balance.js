const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
} = require("discord.js");
const { renderGuildThemeMessage } = require("../../../lib/themes");

module.exports = {
	commandId: "da755842-de42-4232-80e3-5cfb6dd8798e",
	name: "balance",
	aliases: ["bal"],
	description: "View your or another user's balance.",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message) {
		const econ = message.client.db.economy;
		const target = message.mentions.users.first() || message.author;
		const userId = target.id;
		const guildId = message.guildId;

		const [config, balance, rank] = await Promise.all([
			econ.getConfig(guildId),
			econ.getBalance(guildId, userId),
			econ.getRank(guildId, userId),
		]);

		const name =
			balance === 1 ? config.currencyName : config.currencyNamePlural;
		const sym = config.currencySymbol;
		const rankStr = rank ? ` (#${rank})` : "";

		const text = await renderGuildThemeMessage(
			message.client.db.prisma,
			guildId,
			"economyBalance",
			{
				user: target.displayName,
				rank: rankStr,
				symbol: sym,
				amount: balance.toLocaleString(),
				currency: name,
			},
		);

		const container = new ContainerBuilder().addTextDisplayComponents(
			new TextDisplayBuilder().setContent(text),
		);

		message.reply({
			components: [container],
			flags: MessageFlags.IsComponentsV2,
		});
	},
};
