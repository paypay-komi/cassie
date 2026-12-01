const { PermissionsBitField } = require("discord.js");
const {
	ensureGuildData,
	addRule,
	updateRule,
	deleteRule,
} = require("../../../lib/boost/config");
const { RULE_TYPES } = require("../../../lib/boost/constants");
const { parseThresholdDays } = require("../../../lib/boost/time");
const {
	reply,
	ok,
	fail,
	parseId,
	resolveRole,
	ruleLine,
	handleError,
} = require("../../../lib/boost/commandHelpers");

function matchingRules(rules, value) {
	const id = parseId(value);
	return rules.filter(
		(rule) =>
			rule.type === RULE_TYPES.MILESTONE &&
			(rule.id === id || rule.roleId === id),
	);
}

function pickRule(message, rules, value) {
	const matches = matchingRules(rules, value);
	if (matches.length === 1) return { rule: matches[0] };
	if (matches.length > 1) {
		return {
			error: `Multiple milestone rules use that role. Use a rule ID:\n${matches.map((rule) => ruleLine(rule, message.guild)).join("\n\n")}`,
		};
	}
	return {
		error:
			"Rule not found. Use `c.boost milestone list` to see rule IDs, or mention the role.",
	};
}

module.exports = {
	commandId: "b0307603-f353-480c-9f82-835b6671d6f6",
	name: "milestone",
	description: "Manage continuous boost milestone roles",
	aliases: ["milestones"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const { rules } = await ensureGuildData(prisma, guild.id);
			const action = String(args[0] || "list").toLowerCase();
			const milestoneRules = rules.filter(
				(rule) => rule.type === RULE_TYPES.MILESTONE,
			);

			if (action === "list") {
				if (!milestoneRules.length) {
					return reply(
						message,
						"## Boost Milestones\nNo milestone rules yet.\n\n-# Add one with `c.boost milestone add 30d @Role`.",
						0xf47fff,
					);
				}
				return reply(
					message,
					`## Boost Milestones\n${milestoneRules.map((rule) => ruleLine(rule, guild)).join("\n\n")}`,
					0xf47fff,
				);
			}

			if (action === "add") {
				const threshold = parseThresholdDays(args[1]);
				if (!threshold) {
					return fail(
						message,
						"## Invalid Threshold\nUse days, weeks, months, or years, e.g. `30d`, `6w`, `3mo`, `1y`.",
					);
				}
				const role = await resolveRole(guild, args[2]);
				if (!role) {
					return fail(
						message,
						"## Invalid Role\nMention the role to grant at this milestone.",
					);
				}
				const flags = new Set();
				const labelParts = [];
				for (const arg of args.slice(3)) {
					const lower = arg.toLowerCase();
					if (lower === "--replace") flags.add("replace");
					else if (lower === "--remove") flags.add("remove");
					else if (lower === "--no-reearn") flags.add("no-reearn");
					else if (lower === "--no-grant") flags.add("no-grant");
					else if (lower === "--no-remove") flags.add("no-remove");
					else labelParts.push(arg);
				}
				const rule = await addRule(prisma, guild.id, {
					type: RULE_TYPES.MILESTONE,
					roleId: role.id,
					thresholdDays: threshold,
					stackPolicy: flags.has("replace") ? "replace" : "stack",
					retentionPolicy: flags.has("remove") ? "remove" : "keep",
					reEarn: !flags.has("no-reearn"),
					notifyGrant: !flags.has("no-grant"),
					notifyRemove: !flags.has("no-remove"),
					label: labelParts.join(" ").trim() || `${threshold}-day milestone`,
				});
				return ok(
					message,
					`## Milestone Added\n${ruleLine(rule, guild)}`,
				);
			}

			const picked = pickRule(message, rules, args[1] || args[0]);
			if (picked.error) {
				return fail(message, `## Milestone Not Found\n${picked.error}`);
			}
			const rule = picked.rule;

			if (action === "remove" || action === "delete") {
				await deleteRule(prisma, guild.id, rule.id);
				return ok(
					message,
					`## Milestone Removed\n${ruleLine(rule, guild)}\n\nExisting roles were not removed.`,
				);
			}

			if (action === "toggle") {
				const updated = await updateRule(prisma, guild.id, rule.id, {
					enabled: !rule.enabled,
				});
				return ok(
					message,
					`## Milestone ${updated.enabled ? "Enabled" : "Disabled"}\n${ruleLine(updated, guild)}`,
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

			if (action === "stack") {
				const mode = String(args[2] || "").toLowerCase();
				if (!["stack", "replace"].includes(mode)) {
					return fail(
						message,
						"## Invalid Stack Policy\nUse `stack` or `replace`.",
					);
				}
				const updated = await updateRule(prisma, guild.id, rule.id, {
					stackPolicy: mode,
				});
				return ok(
					message,
					`## Stack Policy Updated\n${ruleLine(updated, guild)}`,
				);
			}

			if (action === "reearn") {
				const mode = String(args[2] || "").toLowerCase();
				const enabled = ["on", "true", "yes"].includes(mode);
				if (!enabled && !["off", "false", "no"].includes(mode)) {
					return fail(message, "## Invalid Value\nUse `on` or `off`.");
				}
				const updated = await updateRule(prisma, guild.id, rule.id, {
					reEarn: enabled,
				});
				return ok(
					message,
					`## Re-earn Updated\n${ruleLine(updated, guild)}`,
				);
			}

			return fail(
				message,
				"## Unknown Action\nUse `list`, `add`, `remove`, `toggle`, `retention`, `stack`, or `reearn`.",
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
