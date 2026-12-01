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
	commandId: "26d167e9-9cb8-4880-bb06-300c75f08afa",
	name: "balance",
	parent: "economy",
	description: "Set, add, or remove coins from a user.",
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
		const op = args[0];
		if (!["set", "add", "remove"].includes(op))
			return message.reply(
				v2(
					await theme("economyUsage", {
						usage: "c.economy balance set/add/remove @user <amount>",
					}),
				),
			);

		const target = message.mentions.users.first();
		if (!target)
			return message.reply(v2(await theme("economyMentionUser")));

		const amount = parseInt(args[2], 10);
		if (isNaN(amount) || amount < 0)
			return message.reply(
				v2(await theme("economyInvalidNonNegative")),
			);

		if (op === "set" && amount > econ.MAX_BALANCE)
			return message.reply(
				v2(
					await theme("economyOverflow", {
						total: amount.toLocaleString(),
						max: econ.MAX_BALANCE.toLocaleString(),
					}),
				),
			);

		if (op === "add") {
			const current = await econ.getBalance(
				message.guildId,
				target.id,
			);
			if (current + amount > econ.MAX_BALANCE)
				return message.reply(
					v2(
						await theme("economyOverflow", {
							total: (current + amount).toLocaleString(),
							max: econ.MAX_BALANCE.toLocaleString(),
						}),
					),
				);
		}

		const config = await econ.getConfig(message.guildId);
		const name =
			amount === 1 ? config.currencyName : config.currencyNamePlural;
		const sym = config.currencySymbol;

		try {
			if (op === "set") {
				await econ.setBalance(
					message.guildId,
					target.id,
					amount,
					"Admin set",
				);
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
			} else if (op === "add") {
				await econ.addBalance(
					message.guildId,
					target.id,
					amount,
					"admin_add",
					"Admin add",
				);
				message.reply(
					v2(
						await theme("economyAdminAdded", {
							symbol: sym,
							amount: amount.toLocaleString(),
							currency: name,
							target: `${target}`,
						}),
					),
				);
			} else if (op === "remove") {
				await econ.removeBalance(
					message.guildId,
					target.id,
					amount,
					"admin_remove",
					"Admin remove",
				);
				message.reply(
					v2(
						await theme("economyAdminRemoved", {
							symbol: sym,
							amount: amount.toLocaleString(),
							currency: name,
							target: `${target}`,
						}),
					),
				);
			}
		} catch (e) {
			if (e.message === "Insufficient balance") {
				message.reply(
					v2(await theme("economyAdminInsufficient")),
				);
			} else if (e.code === "P2020") {
				message.reply(
					v2(
						await theme("economyBalanceLimit", {
							max: econ.MAX_BALANCE.toLocaleString(),
						}),
					),
				);
			} else {
				throw e;
			}
		}
	},
};
