const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const automation = require("../../../lib/automation");
const automodNative = require("../../../lib/automodNative");

const FILTER_TYPE = "mentions";

function uniqueIds(ids) {
	return [...new Set((ids || []).filter(Boolean))];
}

function addId(ids, id) {
	return uniqueIds([...(ids || []), id]);
}

function removeId(ids, id) {
	return (ids || []).filter((entry) => entry !== id);
}

function roleLabel(guild, id) {
	return guild.roles.cache.get(id)?.toString() || `${roleMention(id)}`;
}

function listOrNone(guild, ids, formatter) {
	if (!ids?.length) return "None";
	return ids.slice(0, 30).map(formatter).join(", ") + (ids.length > 30 ? `, +${ids.length - 30} more` : "");
}

function usage() {
	return (
		"Usage: `automod mention <add|remove|allow|unallow|list|on|off|clear>`\n" +
		"`automod mention add @role` — protect a role from mentions with a Discord AutoMod rule\n" +
		"`automod mention allow @role` — let a role mention protected roles\n" +
		"`automod mention unallow @role` — remove a role allowance"
	);
}

module.exports = {
	commandId: "d02f7a52-66ca-4050-a70b-aeddbbaa49da",
	name: "mention",
	parent: "automod",
	description: "Restrict who can mention protected roles",
	usage: "automod mention <add|remove|allow|unallow|list|on|off|clear> [@role]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const sub = (args[0] || "").toLowerCase();

		if (!sub || sub === "list") {
			const filter = await prisma.automodFilter.findUnique({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
			});

			const lines = [
				"## Mention restrictions",
				`**Status:** ${filter?.enabled ? "On" : "Off"}`,
				`**Discord AutoMod rule:** ${filter?.nativeRuleId ? "Linked" : "Not created"}`,
				`**Protected roles:** ${listOrNone(guild, filter?.protectedRoleIds, (id) => roleLabel(guild, id))}`,
				`**Allowed roles:** ${listOrNone(guild, filter?.allowedRoleIds, (id) => roleLabel(guild, id))}`,
				"",
				useNote(),
			];

			return message.reply(
				buildMessage(lines.join("\n"), 0x5865f2),
			);
		}

		if (!["add", "remove", "block", "unblock", "allow", "unallow", "on", "off", "clear"].includes(sub)) {
			return message.reply(buildMessage(usage(), 0xe05252));
		}

		const cfg = await automation.ensureAutomodConfig(prisma, guild.id);

		const getFilter = () =>
			prisma.automodFilter.findUnique({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
			});

		const ensureFilter = () =>
			prisma.automodFilter.upsert({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
				create: {
					configId: guild.id,
					type: FILTER_TYPE,
					enabled: false,
					deleteMessage: true,
				},
				update: {},
			});

		const syncNative = async (filter, cfgOverride = cfg) => {
			try {
				const rule = await automodNative.syncMentionRule(
					prisma,
					guild,
					filter,
					cfgOverride,
				);
				return rule
					? " Discord AutoMod rule updated."
					: " Discord AutoMod rule removed.";
			} catch (err) {
				return ` Discord AutoMod rule could not be updated: ${err.message} Bot-side fallback remains active.`;
			}
		};

		if (sub === "clear") {
			await ensureFilter();
			const filter = await prisma.automodFilter.update({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
				data: {
					enabled: false,
					protectedRoleIds: [],
					allowedRoleIds: [],
					allowedUserIds: [],
				},
			});
			const note = await syncNative(filter);
			return message.reply(
				buildMessage(
					`Mention restrictions cleared and disabled.${note}`,
					0x57f287,
				),
			);
		}

		if (sub === "on" || sub === "off") {
			const filter = await getFilter();
			if (sub === "on") {
				if (!filter?.protectedRoleIds?.length) {
					return message.reply(
						buildMessage(
							"Add at least one protected role first with `automod mention add @role`.",
							0xe05252,
						),
					);
				}
				const updated = await prisma.automodFilter.update({
					where: {
						configId_type: {
							configId: guild.id,
							type: FILTER_TYPE,
						},
					},
					data: { enabled: true },
				});
				await prisma.automodConfig.update({
					where: { guildId: guild.id },
					data: { enabled: true },
				});
				const note = await syncNative(updated, {
					...cfg,
					enabled: true,
				});
				return message.reply(
					buildMessage(
						`Mention restrictions **enabled**.${note}`,
						0x57f287,
					),
				);
			}

			await ensureFilter();
			const updated = await prisma.automodFilter.update({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
				data: { enabled: false },
			});
			const note = await syncNative(updated);
			return message.reply(
				buildMessage(
					`Mention restrictions **disabled**.${note}`,
					0xe05252,
				),
			);
		}

		if (sub === "add" || sub === "block" || sub === "remove" || sub === "unblock") {
			const role = message.mentions.roles.first();
			if (!role) {
				return message.reply(
					buildMessage(
						"Mention the role you want to protect. Example: `automod mention add @Verified`.",
						0xe05252,
					),
				);
			}

			const filter = await ensureFilter();
			const adding = sub === "add" || sub === "block";
			const protectedRoleIds = adding
				? addId(filter.protectedRoleIds, role.id)
				: removeId(filter.protectedRoleIds, role.id);

			if (
				adding &&
				protectedRoleIds.length > automodNative.MAX_PROTECTED_ROLES
			) {
				return message.reply(
					buildMessage(
						`Discord AutoMod supports up to ${automodNative.MAX_PROTECTED_ROLES} protected roles in one mention rule.`,
						0xe05252,
					),
				);
			}

			const updated = await prisma.automodFilter.update({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
				data: {
					protectedRoleIds,
					enabled: adding || protectedRoleIds.length > 0,
				},
			});

			if (adding) {
				await prisma.automodConfig.update({
					where: { guildId: guild.id },
					data: { enabled: true },
				});
				const note = await syncNative(updated, {
					...cfg,
					enabled: true,
				});
				return message.reply(
					buildMessage(
						`Now blocking mentions of ${role} with a Discord AutoMod rule. ` +
							"Only allowed roles can still mention it. " +
							"Use `automod mention allow @role` to add them." +
							note,
						0x57f287,
					),
				);
			}

			const note = await syncNative(updated);
			return message.reply(
				buildMessage(
					(protectedRoleIds.length
						? `Stopped blocking mentions of ${role}.`
						: "No protected roles left, so mention restrictions were disabled.") +
						note,
					0x57f287,
				),
			);
		}

		if (sub === "allow" || sub === "unallow") {
			const role = message.mentions.roles.first();
			if (!role) {
				return message.reply(
					buildMessage(
						message.mentions.users.first()
							? "Discord AutoMod rules can only exempt roles, not individual users. Give them an allowed role, then run `automod mention allow @role`."
							: "Mention a role to allow. Example: `automod mention allow @Staff`.",
						0xe05252,
					),
				);
			}

			const filter = await ensureFilter();
			const adding = sub === "allow";
			const allowedRoleIds = adding
				? addId(filter.allowedRoleIds, role.id)
				: removeId(filter.allowedRoleIds, role.id);

			if (
				adding &&
				allowedRoleIds.length > automodNative.MAX_EXEMPT_ROLES
			) {
				return message.reply(
					buildMessage(
						`Discord AutoMod supports up to ${automodNative.MAX_EXEMPT_ROLES} exempt roles in one mention rule.`,
						0xe05252,
					),
				);
			}

			const updated = await prisma.automodFilter.update({
				where: {
					configId_type: {
						configId: guild.id,
						type: FILTER_TYPE,
					},
				},
				data: { allowedRoleIds },
			});
			const note = await syncNative(updated);

			return message.reply(
				buildMessage(
					(adding
						? `Allowed ${role} to mention protected roles.`
						: `Removed ${role} from the mention allowlist.`) +
						note,
					0x57f287,
				),
			);
		}

		return message.reply(buildMessage(usage(), 0xe05252));
	},
};

function useNote() {
	return "-# Uses a native Discord AutoMod rule. Discord can only exempt roles, not individual users, from AutoMod.";
}
