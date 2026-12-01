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
	commandId: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
	name: "take",
	parent: "economy",
	description: "Take coins from a user (admin only).",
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
						usage: "c.economy take @user <amount>",
					}),
				),
			);

		const amount = parseInt(args[1], 10);
		if (isNaN(amount) || amount <= 0)
			return message.reply(
				v2(await theme("economyInvalidPositive")),
			);

		const config = await econ.getConfig(message.guildId);
		const name =
			amount === 1 ? config.currencyName : config.currencyNamePlural;
		const sym = config.currencySymbol;

		try {
			await econ.removeBalance(
				message.guildId,
				target.id,
				amount,
				"admin_take",
				"Admin take",
			);
		} catch (e) {
			if (e.message === "Insufficient balance") {
				return message.reply(
					v2(await theme("economyAdminInsufficient")),
				);
			}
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
				await theme("economyAdminTook", {
					symbol: sym,
					amount: amount.toLocaleString(),
					currency: name,
					target: `${target}`,
				}),
			),
		);
	},
};