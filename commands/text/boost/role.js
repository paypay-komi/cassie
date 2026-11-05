const { PermissionsBitField } = require("discord.js");
const {
	ensureGuildData,
	addRule,
	updateRule,
	deleteRule,
} = require("../../../lib/boost/config");
const { RULE_TYPES } = require("../../../lib/boost/constants");
const {
	reply,
	ok,
	fail,
	parseId,
	resolveRole,
	roleLabel,
	ruleLine,
	handleError,
} = require("../../../lib/boost/commandHelpers");

function findRule(rules, value) {
	const id = parseId(value);
	return rules.find(
		(rule) =>
			rule.type === RULE_TYPES.ACTIVE &&
			(rule.id === id || rule.roleId === id),
	);
}

module.exports = {
	commandId: "4d5e6f70-8b9c-4d3e-9f50-6a7b8c9d0e1f",
	name: "role",
	description: "Manage active booster role rewards",
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const { rules } = await ensureGuildData(prisma, guild.id);
			const action = String(args[0] || "list").toLowerCase();

			if (action === "list") {
				const activeRules = rules.filter(
					(rule) => rule.type === RULE_TYPES.ACTIVE,
				);
				if (!activeRules.length) {
					return reply(
						message,
						"## Active Booster Roles\nNo active booster role rules yet.\n\n-# Add one with `c.boost role add @Role`.",
						0xf47fff,
					);
				}
				return reply(
					message,
					`## Active Booster Roles\n${activeRules.map((rule) => ruleLine(rule, guild)).join("\n\n")}`,
					0xf47fff,
				);
			}

			const legacyAdd = args[0] && /^<@&\d+>$/.test(args[0]);
			if (action === "add" || legacyAdd) {
				const roleArg = legacyAdd ? args[0] : args[1];
				const role = await resolveRole(guild, roleArg);
				if (!role) {
					return fail(
						message,
						"## Invalid Role\nMention the role to grant to active boosters.",
					);
				}
				const label =
					(legacyAdd ? args.slice(1) : args.slice(2))
						.join(" ")
						.trim() || "Active booster reward";
				const rule = await addRule(prisma, guild.id, {
					type: RULE_TYPES.ACTIVE,
					roleId: role.id,
					thresholdDays: 0,
					label,
				});
				return ok(
					message,
					`## Active Booster Role Added\n${ruleLine(rule, guild)}`,
				);
			}

			const rule = findRule(rules, args[1] || args[0]);
			if (!rule) {
				return fail(
					message,
					"## Rule Not Found\nUse `c.boost role list` to see rule IDs, or mention the role.",
				);
			}

			if (action === "remove" || action === "delete") {
				await deleteRule(prisma, guild.id, rule.id);
				return ok(
					message,
					`## Active Booster Role Removed\n${roleLabel(guild, rule.roleId)} will no longer be granted. Existing roles were not removed.`,
				);
			}

			if (action === "toggle") {
				const updated = await updateRule(prisma, guild.id, rule.id, {
					enabled: !rule.enabled,
				});
				return ok(
					message,
					`## Rule ${updated.enabled ? "Enabled" : "Disabled"}\n${ruleLine(updated, guild)}`,
				);
			}

			if (action === "retention") {
				const mode = String(args[2] || "").toLowerCase();
				if (!["keep", "remove"].includes(mode)) {
					return fail(
						message,
						"## Invalid Retention\nUse `keep` or `remove`.",
					);
				}
				const updated = await updateRule(prisma, guild.id, rule.id, {
					retentionPolicy: mode,
				});
				return ok(
					message,
					`## Retention Updated\n${ruleLine(updated, guild)}`,
				);
			}

			return fail(
				message,
				"## Unknown Action\nUse `list`, `add`, `remove`, `toggle`, or `retention`.",
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
