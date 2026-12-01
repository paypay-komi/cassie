const {
	ContainerBuilder,
	TextDisplayBuilder,
	MessageFlags,
	PermissionsBitField,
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
	commandId: "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f",
	name: "set",
	parent: "economy",
	description: "Set a user's coin balance directly (admin only).",
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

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
				v2(
					await theme("economyUsage", {
						usage: "c.economy set @user <amount>",
					}),
				),
			);

		const amount = parseInt(args[1], 10);
		if (isNaN(amount) || amount < 0)
			return message.reply(
				v2(await theme("economyInvalidNonNegative")),
			);

		if (amount > econ.MAX_BALANCE)
			return message.reply(
				v2(
					await theme("economyOverflow", {
						total: amount.toLocaleString(),
						max: econ.MAX_BALANCE.toLocaleString(),
					}),
				),
			);

		const config = await econ.getConfig(message.guildId);
		const name =
			amount === 1 ? config.currencyName : config.currencyNamePlural;
		const sym = config.currencySymbol;

		try {
			await econ.setBalance(
				message.guildId,
				target.id,
				amount,
				"Admin set",
			);
		} catch (e) {
			if (e.code === "P2020")
				return message.reply(
					v2(
						await theme("economyBalanceLimit", {
							max: econ.MAX_BALANCE.toLocaleString(),
						}),
					),
				);
			throw e;
		}

		message.reply(
			v2(
				await theme("economyAdminSet", {
					target: `${target}`,
					symbol: sym,
					amount: amount.toLocaleString(),
					currency: name,
				}),
			),
		);
	},
};