const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const automation = require("../../../lib/automation");
const automod = require("../../../lib/automod");
const { renderGuildThemeMessage } = require("../../../lib/themes");
module.exports = {
	commandId: "f8283c69-e351-497b-83ee-acdf11cd5266",
	name: "config",
	parent: "automod",
	description: "View or configure automod global settings",
	usage:
		"automod config [punishment warn,timeout|delete on|off|strikes on|off|maxstrikes 1-50|log #channel]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const theme = (key, vars) =>
			renderGuildThemeMessage(prisma, guild.id, key, vars);
		const cfg = await automation.ensureAutomodConfig(prisma, guild.id);
		const setting = (args[0] || "").toLowerCase();
		const value = args.slice(1).join(" ");

		if (!setting) {
			const filters = cfg.filters || [];
			const enabled = filters.filter(function(f) {
				return f.enabled && automod.CORE_FILTER_TYPES.includes(f.type);
			});
			const unsupported = filters.filter(function(f) {
				return f.enabled && automod.ADVANCED_FILTER_TYPES.includes(f.type);
			});
			const actions = automod.getEffectiveActions(cfg, null);
			const lines = [
				await theme("automodConfigEnabled", {
					value: cfg.enabled ? "Yes" : "No",
				}),
				await theme("automodConfigActions", {
					value: actions.length ? actions.join(" + ") : "None",
				}),
				await theme("automodConfigDelete", {
					value: automod.getEffectiveDeleteMessage(cfg, null)
						? "Yes"
						: "No",
				}),
				await theme("automodConfigStrikes", {
					value: cfg.strikesEnabled
						? "On (" +
							cfg.maxStrikes +
							" max, " +
							cfg.strikeDecayHours +
							"h decay)"
						: "Off",
				}),
				await theme("automodConfigActiveFilters", {
					value:
						enabled.map(function (f) {
							return f.type;
						}).join(", ") || "None",
				}),
			];
			if (unsupported.length) {
				lines.push(
					await theme("automodConfigUnsupported", {
						value: unsupported
							.map(function (f) {
								return f.type;
							})
							.join(", "),
					}),
				);
			}
			return message.reply(
				buildMessage(
					await theme("automodConfigHeader", {
						lines: lines.join("\n"),
					}),
					0x5865f2,
				),
			);
		}

		if (setting === "punishment") {
			const requested = value
				.split(",")
				.map((entry) => entry.trim().toLowerCase())
				.filter(Boolean);
			if (!requested.length) {
				return message.reply(
					buildMessage(
						await theme("automodConfigPunishmentUsage"),
						0xe05252,
					),
				);
			}
			if (requested.length === 1 && requested[0] === "delete") {
				await prisma.automodConfig.update({
					where: { guildId: guild.id },
					data: { punishments: [], punishment: "delete", deleteMessage: true },
				});
				return message.reply(
					buildMessage(
						await theme(
							"automodConfigPunishmentCleared",
						),
						0x57f287,
					),
				);
			}
			const error = automod.validateActions(requested);
			if (error) return message.reply(buildMessage(error + " Valid: " + automod.MEMBER_ACTIONS.join(", "), 0xe05252));
			const actions = automod.normalizeActions(requested);
			await prisma.automodConfig.update({
				where: { guildId: guild.id },
				data: {
					punishments: actions,
					punishment: automod.legacyPunishment(actions, cfg.deleteMessage) || "delete",
				},
			});
			return message.reply(
				buildMessage(
					await theme("automodConfigPunishmentSet", {
						actions: actions.join(" + ") || "None",
					}),
					0x57f287,
				),
			);
		}

		if (setting === "delete") {
			if (!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(value)) {
				return message.reply(
					buildMessage(
						await theme("automodConfigDeleteUsage"),
						0xe05252,
					),
				);
			}
			const on = ["on", "true", "yes", "enable"].includes(value);
			await prisma.automodConfig.update({
				where: { guildId: guild.id },
				data: {
					deleteMessage: on,
					punishment: automod.legacyPunishment(automod.getEffectiveActions(cfg, null), on) || "delete",
				},
			});
			return message.reply(
				buildMessage(
					await theme("automodConfigDeleteSet", {
						state: on ? "on" : "off",
					}),
					0x57f287,
				),
			);
		}
		if (setting === "strikes") {
			if (!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(value)) {
				return message.reply(
					buildMessage(
						await theme("automodConfigStrikesUsage"),
						0xe05252,
					),
				);
			}
			const on = ["on", "true", "yes", "enable"].includes(value);
			await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { strikesEnabled: on } });
			return message.reply(
				buildMessage(
					await theme("automodConfigStrikesSet", {
						state: on ? "enabled" : "disabled",
					}),
					0x57f287,
				),
			);
		}
		if (setting === "maxstrikes") {
			const n = parseInt(value, 10);
			if (!Number.isInteger(n) || n < 1 || n > 50)
				return message.reply(
					buildMessage(
						await theme("automodConfigMaxStrikesUsage"),
						0xe05252,
					),
				);
			await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { maxStrikes: n } });
			return message.reply(
				buildMessage(
					await theme("automodConfigMaxStrikesSet", {
						value: n,
					}),
					0x57f287,
				),
			);
		}
		if (setting === "log") {
			const ch = message.mentions.channels.first();
			const clear = ["none", "clear", "off", "0"].includes(value.toLowerCase());
			if (!ch && !clear) {
				return message.reply(
					buildMessage(
						await theme("automodConfigLogUsage"),
						0xe05252,
					),
				);
			}
			if (ch && !ch.isTextBased()) {
				return message.reply(
					buildMessage(
						await theme("automodConfigLogTextOnly"),
						0xe05252,
					),
				);
			}
			await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { logChannelId: ch ? ch.id : null } });
			return message.reply(
				buildMessage(
					await theme(
						ch
							? "automodConfigLogSet"
							: "automodConfigLogCleared",
						{ channel: ch ? `${ch}` : "" },
					),
					0x57f287,
				),
			);
		}

		return message.reply(
			buildMessage(await theme("automodConfigOptions"), 0xe05252),
		);
	},
};