// AI-assisted: dedicated configuration for the per-guild crosschannel automod filter.
const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const automation = require("../../../lib/automation");
const automod = require("../../../lib/automod");
const crosschannel = require("../../../lib/crosschannel");
const { parseDuration, formatDurationShort } = require("../../../lib/duration");

function showStatus(cfg, filter) {
	const settings = crosschannel.getSettings(filter, cfg);
	const lines = [
		`**Automod:** ${cfg.enabled ? "enabled" : "disabled"}`,
		`**Cross-channel filter:** ${filter?.enabled ? "enabled" : "disabled"}`,
		`**Threshold:** more than ${settings.threshold} rapid channel hops`,
		`**Window:** ${settings.window} seconds`,
		`**Actions:** ${settings.punishments.join(" + ") || "None"}` +
			(settings.punishments.includes("timeout")
				? ` (${settings.punishmentDuration ? formatDurationShort(settings.punishmentDuration) : "default duration"})`
				: ""),
		`**Delete messages:** ${settings.deleteMessage ? "Yes" : "No"}`,
		`**Offender role:** ${settings.offenderRoleId ? `${roleMention(settings.offenderRoleId)}` : "None"}`,
		`**Log channel:** ${cfg.logChannelId ? `${channelMention(cfg.logChannelId)}` : "None"}`,
		`**Log attachments:** ${settings.logAttachments ? "Yes" : "No"}`,
	];
	if (!cfg.enabled)
		lines.push("", "Run `automod enable on` or `automod crosschannel on` to enable it.");
	return buildMessage(
		"## Cross-channel spam filter\n" + lines.join("\n"),
		0x5865f2,
	);
}

module.exports = {
	commandId: "29c64c55-d0dd-42c4-bbf2-0e241c651114",
	name: "crosschannel",
	parent: "automod",
	description: "Configure the cross-channel spam filter",
	usage:
		"automod crosschannel [on|off|threshold|window|punishment warn,timeout,delete|duration|role|log|attachments] [value]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const setting = (args[0] || "show").toLowerCase();
		const value = args.slice(1).join(" ").trim();
		const cfg = await automation.ensureAutomodConfig(prisma, guild.id);
		const filter = automation.getFilter(cfg, crosschannel.FILTER_TYPE);

		if (["show", "status", "view"].includes(setting))
			return message.reply(showStatus(cfg, filter));

		if (["on", "off", "enable", "disable"].includes(setting)) {
			const enabled = ["on", "enable"].includes(setting);
			const wasAutomodEnabled = cfg.enabled;
			await crosschannel.setCrosschannelEnabled(prisma, guild.id, enabled);
			return message.reply(
				buildMessage(
					`Cross-channel filter **${enabled ? "enabled" : "disabled"}**.` +
						(enabled && !wasAutomodEnabled
							? " Automod was enabled as well."
							: ""),
					enabled ? 0x57f287 : 0xe05252,
				),
			);
		}

		if (setting === "threshold") {
			const threshold = crosschannel.clampInt(value, NaN, 1, 50);
			if (!Number.isFinite(threshold))
				return message.reply(
					buildMessage("Provide a threshold from 1 to 50.", 0xe05252),
				);
			await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
				threshold,
			});
			return message.reply(
				buildMessage(
					`Cross-channel threshold set to **${threshold}** hops.`,
					0x57f287,
				),
			);
		}

		if (setting === "window") {
			const window = crosschannel.clampInt(value, NaN, 1, 300);
			if (!Number.isFinite(window))
				return message.reply(
					buildMessage("Provide a window from 1 to 300 seconds.", 0xe05252),
				);
			await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
				window,
			});
			return message.reply(
				buildMessage(
					`Cross-channel window set to **${window}** seconds.`,
					0x57f287,
				),
			);
		}

		if (setting === "punishment") {
			const requested = String(value)
				.split(",")
				.map((entry) => entry.trim().toLowerCase())
				.filter(Boolean);
			const deleteMessage = requested.includes("delete");
			const actions = requested.filter((entry) => entry !== "delete");
			const error = automod.validateActions(actions);
			if (error || (!actions.length && !deleteMessage))
				return message.reply(
					buildMessage(
						(error || "Provide at least one punishment.") +
							" Valid: " +
							automod.MEMBER_ACTIONS.join(", ") +
							", delete",
						0xe05252,
					),
				);
			const normalized = automod.normalizeActions(actions);
			await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
				punishments: normalized,
				deleteMessage,
			});
			return message.reply(
				buildMessage(
					`Cross-channel actions set to **${normalized.join(" + ") || "none"}**` +
						(deleteMessage ? " with message deletion." : " without message deletion."),
					0x57f287,
				),
			);
		}

		if (setting === "duration") {
			if (["default", "inherit", "none", "clear", "0"].includes(value.toLowerCase())) {
				await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
					punishmentDuration: null,
				});
				return message.reply(
					buildMessage(
						"Cross-channel timeout duration will use the default.",
						0x57f287,
					),
				);
			}
			const duration = parseDuration(value);
			if (
				!Number.isInteger(duration) ||
				duration < 1 ||
				duration > 2419200
			)
				return message.reply(
					buildMessage(
						"Provide a timeout duration like 30m, 2h, 1d, or 1h 30m (max 28d).",
						0xe05252,
					),
				);
			await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
				punishmentDuration: duration,
			});
			return message.reply(
				buildMessage(
					`Cross-channel timeout set to **${formatDurationShort(duration)}**.`,
					0x57f287,
				),
			);
		}

		if (setting === "role") {
			if (["none", "clear", "off", "0"].includes(value.toLowerCase())) {
				await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
					offenderRoleId: null,
				});
				return message.reply(
					buildMessage("Cross-channel offender role cleared.", 0x57f287),
				);
			}

			const role =
				message.mentions.roles.first() ||
				(value
					? await guild.roles.fetch(value).catch(() => null)
					: null);
			if (!role)
				return message.reply(
					buildMessage("Mention a role or use `none`.", 0xe05252),
				);
			await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
				offenderRoleId: role.id,
			});
			const me = guild.members.me;
			const warning =
				me && role.position >= me.roles.highest.position
					? " The role is above the bot, so it cannot be assigned."
					: "";
			return message.reply(
				buildMessage(
					`Cross-channel offender role set to ${role}.${warning}`,
					0x57f287,
				),
			);
		}

		if (setting === "log") {
			if (["none", "clear", "off", "0"].includes(value.toLowerCase())) {
				await prisma.automodConfig.update({
					where: { guildId: guild.id },
					data: { logChannelId: null },
				});
				return message.reply(
					buildMessage("Cross-channel log channel cleared.", 0x57f287),
				);
			}
			const channel =
				message.mentions.channels.first() ||
				(value
					? await guild.channels.fetch(value).catch(() => null)
					: null);
			if (!channel || !channel.isTextBased())
				return message.reply(
					buildMessage("Mention a text channel or use `none`.", 0xe05252),
				);
			await prisma.automodConfig.update({
				where: { guildId: guild.id },
				data: { logChannelId: channel.id },
			});
			return message.reply(
				buildMessage(`Cross-channel log channel set to ${channel}.`, 0x57f287),
			);
		}

		if (setting === "attachments") {
			const input = value.toLowerCase();
			if (
				!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(
					input,
				)
			)
				return message.reply(
					buildMessage("Use `attachments on` or `attachments off`.", 0xe05252),
				);
			const enabled = ["on", "true", "yes", "enable"].includes(input);
			await crosschannel.ensureCrosschannelFilter(prisma, guild.id, {
				logAttachments: enabled,
			});
			return message.reply(
				buildMessage(
					`Logging attachments for cross-channel spam **${enabled ? "enabled" : "disabled"}**.`,
					0x57f287,
				),
			);
		}

		return message.reply(
			buildMessage(
				"Usage: `automod crosschannel [on|off|threshold|window|punishment|duration|role|log|attachments] [value]`",
				0xe05252,
			),
		);
	},
};
