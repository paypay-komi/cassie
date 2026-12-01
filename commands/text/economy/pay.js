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
	commandId: "e622eb55-e929-4c73-9ec8-1a0c06ee48e7",
	name: "pay",
	description: "Send coins to another user. A tax may be deducted.",
	guildUse: true,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message, args) {
		const econ = message.client.db.economy;
		const theme = (key, vars) =>
			renderGuildThemeMessage(
				message.client.db.prisma,
				message.guildId,
				key,
				vars,
			);
		const target = message.mentions.users.first();
		if (!target)
			return message.reply(
				v2(await theme("economyPayUsage")),
			);
		if (target.id === message.author.id)
			return message.reply(v2(await theme("economyPaySelf")));

		const amount = parseInt(args[1], 10);
		if (isNaN(amount) || amount <= 0)
			return message.reply(
				v2(await theme("economyInvalidPositive")),
			);

		const config = await econ.getConfig(message.guildId);
		if (!config.enabled)
			return message.reply(v2(await theme("economyDisabled")));

		try {
			await econ.removeBalance(
				message.guildId,
				message.author.id,
				amount,
				"pay",
				`Paid ${target.displayName}`,
			);

			let received = amount;
			let tax = 0;
			if (config.taxRate > 0) {
				tax = Math.floor((amount * config.taxRate) / 100);
				received = amount - tax;
			}

			await econ.addBalance(
				message.guildId,
				target.id,
				received,
				"pay",
				`Received from ${message.author.displayName}`,
			);

			const name =
				received === 1
					? config.currencyName
					: config.currencyNamePlural;
			const sym = config.currencySymbol;

			const taxText =
				tax > 0
					? await theme("economyPayTax", {
							symbol: sym,
							tax: tax.toLocaleString(),
							currency:
								tax === 1
									? config.currencyName
									: config.currencyNamePlural,
						})
					: "";
			const text = await theme("economyPaySuccess", {
				symbol: sym,
				amount: received.toLocaleString(),
				currency: name,
				target: `${target}`,
			});
			message.reply(v2(`${text}${taxText}`));
		} catch (e) {
			if (e.message === "Insufficient balance") {
				message.reply(v2(await theme("economyInsufficient")));
			} else {
				throw e;
			}
		}
	},
};
