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
	commandId: "479d9cc3-5340-458a-a36b-8f8a0ffb6552",
	name: "transactions",
	aliases: ["tx", "history"],
	description: "View your transaction history.",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},

	async execute(message, args) {
		const econ = message.client.db.economy;
		const config = await econ.getConfig(message.guildId);
		const page = parseInt(args[0], 10) || 1;

		const {
			rows,
			page: curPage,
			totalPages,
		} = await econ.getTransactions(
			message.guildId,
			message.author.id,
			page,
			10,
		);

		if (rows.length === 0)
			return message.reply(
				v2(
					await renderGuildThemeMessage(
						message.client.db.prisma,
						message.guildId,
						"economyTransactionsEmpty",
					),
				),
			);

		const lines = await Promise.all(
			rows.map(async (t) => {
				const sym = config.currencySymbol;
				const sign = t.amount >= 0 ? "+" : "";
				const name =
					Math.abs(t.amount) === 1
						? config.currencyName
						: config.currencyNamePlural;
				const ts = `<t:${Math.floor(t.createdAt.getTime() / 1000)}:R>`;
				return renderGuildThemeMessage(
					message.client.db.prisma,
					message.guildId,
					"economyTransactionRow",
					{
						time: ts,
						sign,
						symbol: sym,
						amount: t.amount.toLocaleString(),
						currency: name,
						description: t.description || t.type,
					},
				);
			}),
		);

		const header = await renderGuildThemeMessage(
			message.client.db.prisma,
			message.guildId,
			"economyTransactionsHeader",
			{ page: curPage, totalPages },
		);
		message.reply(v2(`${header}\n${lines.join("\n")}`));
	},
};
