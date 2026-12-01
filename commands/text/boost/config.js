const { PermissionsBitField } = require("discord.js");
const {
	ensureGuildData,
	updateConfig,
} = require("../../../lib/boost/config");
const { getGuildHealth } = require("../../../lib/boost/service");
const { parseGraceDays } = require("../../../lib/boost/time");
const {
	reply,
	ok,
	fail,
	parseOnOff,
	resolveChannel,
	resolveRole,
	configSummary,
	handleError,
} = require("../../../lib/boost/commandHelpers");

const BOOLEAN_KEYS = {
	enabled: "enabled",
	system: "enabled",
	notifications: "notificationsEnabled",
	rewards: "rewardsEnabled",
	tracking: "trackingEnabled",
	milestones: "milestonesEnabled",
};

module.exports = {
	commandId: "377049c1-60aa-4603-966b-37f26eb7032f",
	name: "config",
	description: "View or change boost system settings",
	aliases: ["settings"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const key = String(args[0] || "").toLowerCase();
			const value = args.slice(1).join(" ").trim();

			if (!key || key === "show" || key === "view") {
				const { config, templates, rules } = await ensureGuildData(
					prisma,
					guild.id,
				);
				const health = await getGuildHealth(prisma, guild.id);
				return reply(
					message,
					`## Boost Configuration\n${configSummary({
						config,
						templates,
						rules,
						health,
						guild,
					})}\n\n-# Use \`c.boost config <setting> <value>\` to change a setting.`,
					0xf47fff,
				);
			}

			if (BOOLEAN_KEYS[key]) {
				const enabled = parseOnOff(value);
				if (enabled === null) {
					return fail(
						message,
						`## Missing Value\nUse \`c.boost config ${key} on\` or \`off\`.`,
					);
				}
				await updateConfig(prisma, guild.id, {
					[BOOLEAN_KEYS[key]]: enabled,
				});
				return ok(
					message,
					`## Setting Updated\n**${key}** is now **${enabled ? "on" : "off"}**.`,
				);
			}

			if (key === "mode") {
				const mode = value.toLowerCase();
				if (!["separate", "combined"].includes(mode)) {
					return fail(
						message,
						"## Invalid Mode\nUse `separate` or `combined`.",
					);
				}
				await updateConfig(prisma, guild.id, {
					notificationMode: mode,
				});
				return ok(
					message,
					`## Setting Updated\nNotification mode is now **${mode}**.`,
				);
			}

			if (key === "grace" || key === "graceperiod") {
				const days = parseGraceDays(value);
				if (days === null) {
					return fail(
						message,
						"## Invalid Grace Period\nUse a whole number of days from 0 to 30.",
					);
				}
				await updateConfig(prisma, guild.id, {
					streakGraceDays: days,
				});
				return ok(
					message,
					`## Setting Updated\nStreak grace period is now **${days} day${days === 1 ? "" : "s"}**.`,
				);
			}

			if (key === "channel" || key === "admin" || key === "adminchannel") {
				let channel = null;
				if (value && value.toLowerCase() !== "none") {
					channel = await resolveChannel(guild, value);
					if (!channel || !channel.isTextBased()) {
						return fail(
							message,
							"## Invalid Channel\nMention a text channel or use `none`.",
						);
					}
				}
				await updateConfig(prisma, guild.id, {
					[key === "channel" ? "channelId" : "adminChannelId"]:
						channel?.id || null,
				});
				return ok(
					message,
					`## Setting Updated\n**${key === "channel" ? "Notification" : "Admin"} channel** is now ${channel ? `${channel}` : "not set"}.`,
				);
			}

			if (key === "role") {
				let role = null;
				if (value && value.toLowerCase() !== "none") {
					role = await resolveRole(guild, value);
					if (!role) {
						return fail(
							message,
							"## Invalid Role\nMention a role or use `none`.",
						);
					}
				}
				await updateConfig(prisma, guild.id, {
					roleId: role?.id || null,
				});
				return ok(
					message,
					`## Setting Updated\nLegacy booster role is now ${role ? `${role}` : "not set"}.\n\n-# Reward rules are managed separately with \`c.boost role\`.`,
				);
			}

			return fail(
				message,
				[
					"## Unknown Setting",
					"Use one of: `enabled`, `notifications`, `rewards`, `tracking`, `milestones`, `mode`, `grace`, `channel`, `admin`, `role`.",
				].join("\n"),
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
