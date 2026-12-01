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
	commandId: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
	name: "give",
	parent: "economy",
	description: "Give coins to a user (admin only).",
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
						usage: "c.economy give @user <amount>",
					}),
				),
			);

		const amount = parseInt(args[1], 10);
		if (isNaN(amount) || amount <= 0)
			return message.reply(
				v2(await theme("economyInvalidPositive")),
			);

		const current = await econ.getBalance(message.guildId, target.id);
		if (current + amount > econ.MAX_BALANCE)
			return message.reply(
				v2(
					await theme("economyOverflow", {
						total: (current + amount).toLocaleString(),
						max: econ.MAX_BALANCE.toLocaleString(),
					}),
				),
			);

		const config = await econ.getConfig(message.guildId);
		const name =
			amount === 1 ? config.currencyName : config.currencyNamePlural;
		const sym = config.currencySymbol;

		try {
			await econ.addBalance(
				message.guildId,
				target.id,
				amount,
				"admin_give",
				"Admin give",
			);
		} catch (e) {
			if (e.code === "P2020")
				return message.reply(
					v2(
						await theme("economyOverflow", {
							total: (current + amount).toLocaleString(),
							max: econ.MAX_BALANCE.toLocaleString(),
						}),
					),
				);
			throw e;
		}

		message.reply(
			v2(
				await theme("economyAdminGive", {
					symbol: sym,
					amount: amount.toLocaleString(),
					currency: name,
					target: `${target}`,
				}),
			),
		);
	},
};