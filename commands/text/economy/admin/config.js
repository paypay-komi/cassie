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

const KEYS = [
	"currencyName",
	"currencyNamePlural",
	"currencySymbol",
	"dailyBase",
	"dailyStreakBonus",
	"dailyCap",
	"streakResetDays",
	"workMin",
	"workMax",
	"workCooldown",
	"workStreakBonus",
	"workStreakDecayInterval",
	"taxRate",
	"economyChannel",
];

module.exports = {
	commandId: "688e68d4-e7f0-414c-b8e5-35064ac0acc0",
	name: "config",
	parent: "economy",
	description: "View or edit economy settings.",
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

		if (!args.length) {
			const config = await econ.getConfig(message.guildId);
			const notSet = await theme("economyConfigNotSet");
			const lines = await Promise.all(
				KEYS.map((k) =>
					theme("economyConfigLine", {
						key: k,
						value: config[k] ?? notSet,
					}),
				),
			);
			return message.reply(
				v2(
					await theme("economyConfigHeader", {
						lines: lines.join("\n"),
					}),
				),
			);
		}

		const key = args[0];
		if (!KEYS.includes(key))
			return message.reply(
				v2(
					await theme("economyConfigUnknownKey", {
						key,
						keys: KEYS.join(", "),
					}),
				),
			);

		const val = args.slice(1).join(" ");
		if (!val)
			return message.reply(
				v2(await theme("economyConfigUsage", { key })),
			);

		const parsed = {};
		if (
			[
				"dailyBase",
				"dailyStreakBonus",
				"dailyCap",
				"streakResetDays",
				"workMin",
				"workMax",
				"workCooldown",
				"workStreakBonus",
				"workStreakDecayInterval",
				"taxRate",
			].includes(key)
		) {
			const num = parseInt(val, 10);
			if (isNaN(num))
				return message.reply(
					v2(await theme("economyConfigNumber")),
				);
			if (key === "taxRate" && (num < 0 || num > 100))
				return message.reply(
					v2(await theme("economyConfigTaxRange")),
				);
			parsed[key] = num;
		} else if (key === "economyChannel") {
			// Store a bare channel id so the channel lock can match it.
			if (["off", "none", "clear"].includes(val.toLowerCase())) {
				parsed[key] = null;
			} else {
				const id = val.replace(/[<#>]/g, "");
				if (!message.guild.channels.cache.has(id)) {
					return message.reply(v2(await theme("economyConfigUsage", { key })));
				}
				parsed[key] = id;
			}
		} else {
			parsed[key] = val;
		}

		await econ.updateConfig(message.guildId, parsed);
		message.reply(
			v2(
				await theme("economyConfigSet", {
					key,
					value: parsed[key] ?? "off",
				}),
			),
		);
	},
};
