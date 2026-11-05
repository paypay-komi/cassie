const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const automation = require("../../../lib/automation");
const automod = require("../../../lib/automod");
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
				"**Enabled:** " + (cfg.enabled ? "Yes" : "No"),
				"**Default actions:** " + (actions.length ? actions.join(" + ") : "None"),
				"**Delete message:** " + (automod.getEffectiveDeleteMessage(cfg, null) ? "Yes" : "No"),
				"**Strikes:** " + (cfg.strikesEnabled ? "On (" + cfg.maxStrikes + " max, " + cfg.strikeDecayHours + "h decay)" : "Off"),
				"**Active filters:** " + (enabled.map(function(f) { return f.type; }).join(", ") || "None"),
			];
			if (unsupported.length) {
				lines.push("**Saved but unsupported:** " + unsupported.map(function(f) { return f.type; }).join(", "));
			}
			return message.reply(buildMessage("## Automod Config\n" + lines.join("\n"), 0x5865f2));
		}

		if (setting === "punishment") {
			const requested = value
				.split(",")
				.map((entry) => entry.trim().toLowerCase())
				.filter(Boolean);
			if (!requested.length) {
				return message.reply(
					buildMessage(
						"Provide actions, for example `automod config punishment warn,timeout`.",
						0xe05252,
					),
				);
			}
			if (requested.length === 1 && requested[0] === "delete") {
				await prisma.automodConfig.update({
					where: { guildId: guild.id },
					data: { punishments: [], punishment: "delete", deleteMessage: true },
				});
				return message.reply(buildMessage("Default actions cleared; offending messages will be deleted.", 0x57f287));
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
			return message.reply(buildMessage("Default actions set to **" + (actions.join(" + ") || "None") + "**.", 0x57f287));
		}

		if (setting === "delete") {
			if (!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(value)) {
				return message.reply(
					buildMessage("Usage: `automod config delete <on|off>`", 0xe05252),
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
			return message.reply(buildMessage("Deleting offending messages is **" + (on ? "on" : "off") + "**.", 0x57f287));
		}
		if (setting === "strikes") {
			if (!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(value)) {
				return message.reply(
					buildMessage("Usage: `automod config strikes <on|off>`", 0xe05252),
				);
			}
			const on = ["on", "true", "yes", "enable"].includes(value);
			await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { strikesEnabled: on } });
			return message.reply(buildMessage("Strikes **" + (on ? "enabled" : "disabled") + "**.", 0x57f287));
		}
		if (setting === "maxstrikes") {
			const n = parseInt(value, 10);
			if (!Number.isInteger(n) || n < 1 || n > 50)
				return message.reply(buildMessage("Provide a number from 1 to 50.", 0xe05252));
			await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { maxStrikes: n } });
			return message.reply(buildMessage("Max strikes set to **" + n + "**.", 0x57f287));
		}
		if (setting === "log") {
			const ch = message.mentions.channels.first();
			const clear = ["none", "clear", "off", "0"].includes(value.toLowerCase());
			if (!ch && !clear) {
				return message.reply(
					buildMessage("Mention a text channel or use `none`.", 0xe05252),
				);
			}
			if (ch && !ch.isTextBased()) {
				return message.reply(
					buildMessage("The log channel must be a text channel.", 0xe05252),
				);
			}
			await prisma.automodConfig.update({ where: { guildId: guild.id }, data: { logChannelId: ch ? ch.id : null } });
			return message.reply(buildMessage(ch ? "Log channel set to " + ch + "." : "Log channel cleared.", 0x57f287));
		}

		return message.reply(buildMessage("Options: punishment, delete, strikes, maxstrikes, log", 0xe05252));
	},
};