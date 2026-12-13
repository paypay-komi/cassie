const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const { renderGuildThemeMessage } = require("../../../lib/themes");

function coin(config, amount) {
	const label = Math.abs(amount) === 1 ? config.currencyName : config.currencyNamePlural;
	return `${config.currencySymbol} ${amount.toLocaleString()} ${label}`;
}

module.exports = {
	commandId: "98da459c-13e4-4923-8625-fd0af25060f3",
	name: "list",
	parent: "shop",
	description: "List items for sale in this server.",
	slash: false,

	async execute(message) {
		const config = await message.client.db.economy.getConfig(message.guildId);
		if (!config.enabled) {
			return message.reply(buildMessage(await renderGuildThemeMessage(
				message.client.db.prisma, message.guildId, "economyDisabled",
			)));
		}
		const items = await db.prisma.shopItem.findMany({
			where: { guildId: message.guildId, enabled: true },
			orderBy: [{ price: "asc" }, { name: "asc" }],
			take: 20,
		});
		if (!items.length) {
			return message.reply(buildMessage("The shop is empty. A manager can add something with `shop add`."));
		}
		const lines = ["## Shop", ...items.map((item) => {
			const sell = item.sellPrice == null ? "not sellable" : `sell ${coin(config, item.sellPrice)}`;
			const stock = item.stock == null ? "" : ` · ${item.stock} left`;
			const role = item.roleId ? " · grants a role when used" : "";
			return `**${item.name}** — ${coin(config, item.price)} (${sell})${stock}${role}`;
		})];
		lines.push("\nBuy with `buy <item>` or `buy <amount> <item>`.");
		return message.reply(buildMessage(lines.join("\n")));
	},
};
