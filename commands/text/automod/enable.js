const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const automation = require("../../../lib/automation");
const automodNative = require("../../../lib/automodNative");
const { renderGuildThemeMessage } = require("../../../lib/themes");
module.exports = {
	commandId: "b49ae84f-5fbb-44c7-a03e-dbf8959113a2",
	name: "enable",
	parent: "automod",
	description: "Enable or disable automod",
	usage: "automod enable <on|off>",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const theme = (key, vars) =>
			renderGuildThemeMessage(prisma, guild.id, key, vars);
		const value = (args[0] || "").toLowerCase();
		if (!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(value)) {
			return message.reply(
				buildMessage(
					await theme("automodUsageEnable"),
					0xe05252,
				),
			);
		}
		const on = ["on", "true", "yes", "enable"].includes(value);

		const cfg = await automation.ensureAutomodConfig(prisma, guild.id);
		await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { enabled: on } });

		let suffix = "";
		const mentions = await prisma.automodFilter.findUnique({
			where: { configId_type: { configId: guild.id, type: "mentions" } },
		});
		if (mentions) {
			try {
				await automodNative.syncMentionRule(prisma, guild, mentions, {
					...cfg,
					enabled: on,
				});
			} catch (err) {
				suffix = await theme("automodNativeError", {
					error: err.message,
				});
			}
		}

		return message.reply(
			buildMessage(
				(await theme(on ? "automodEnabled" : "automodDisabled")) +
					suffix,
				on ? 0x57f287 : 0xe05252,
			),
		);
	},
};