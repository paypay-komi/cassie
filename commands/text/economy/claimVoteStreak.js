const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
} = require("discord.js");
const db = require("../../../db");
const { renderGuildThemeMessage } = require("../../../lib/themes");

module.exports = {
	commandId: "e1a4efda-c860-451a-bf3d-c59fbbe5eae8",
	name: "ClaimVoteStreak",
	description: "Claim your vote reward. Streaks increase the payout.",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message) {
		const econ = db.economy;
		const config = await econ.getConfig(message.guildId);
		if (!config.enabled) {
			const { buildMessage } = require("../../../lib/v2Reply");
			return message.reply(buildMessage(await renderGuildThemeMessage(message.client.db.prisma, message.guildId, "economyDisabled")));
		}
		const result = await econ.claimVoteStreakReward(
			message.guildId,
			message.author.id,
		);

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
							"economyVoteStreak",
							{ streak: result.streak },
						)
					: "";
			text = await renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				"economyVoteSuccess",
				{
					symbol: sym,
					amount: result.amount.toLocaleString(),
					currency: name,
					streak,
				},
			);
		} else {
			const key =
				result.reason === "expired"
					? "economyVoteExpired"
					: result.reason === "already_claimed"
						? "economyVoteAlreadyClaimed"
						: "economyVoteNoVotes";
			text = await renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				key,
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
