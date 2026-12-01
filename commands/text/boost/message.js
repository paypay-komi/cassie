const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const {
	ensureGuildData,
	updateTemplate,
	resetTemplate,
	templateMap,
} = require("../../../lib/boost/config");
const { BOOST_EVENTS, RULE_TYPES } = require("../../../lib/boost/constants");
const { baseState } = require("../../../lib/boost/state");
const { buildContext } = require("../../../lib/boost/placeholders");
const { renderBoostMessage } = require("../../../lib/boost/renderer");
const {
	reply,
	ok,
	fail,
	parseOnOff,
	parseEvent,
	resolveRole,
	templateLine,
	handleError,
} = require("../../../lib/boost/commandHelpers");

function cleanValue(value) {
	let text = String(value || "").trim();
	if (
		(text.startsWith('"') && text.endsWith('"')) ||
		(text.startsWith("'") && text.endsWith("'"))
	) {
		text = text.slice(1, -1);
	}
	return text.replace(/\\n/g, "\n");
}

function fieldPatch(field, value) {
	const key = String(field || "").toLowerCase();
	const text = cleanValue(value);
	const none = text.toLowerCase() === "none";
	if (key === "enabled") {
		const enabled = parseOnOff(text);
		if (enabled === null) throw new Error("Use `on` or `off` for enabled.");
		return { enabled };
	}
	if (key === "separator") {
		const enabled = parseOnOff(text);
		if (enabled === null) throw new Error("Use `on` or `off` for separator.");
		return { showSeparator: enabled };
	}
	if (key === "mention" || key === "mentionmode") {
		if (!["none", "user"].includes(text.toLowerCase())) {
			throw new Error("Mention mode must be `none` or `user`.");
		}
		return { mentionMode: text.toLowerCase() };
	}
	if (key === "title") return { title: none ? null : text };
	if (key === "body") return { body: none ? "" : text };
	if (key === "footer") return { footer: none ? null : text };
	if (key === "color" || key === "colour") {
		return { color: none ? null : text };
	}
	if (key === "thumbnail" || key === "thumbnailurl") {
		return { thumbnailUrl: none ? null : text };
	}
	if (key === "image" || key === "imageurl") {
		return { imageUrl: none ? null : text };
	}
	throw new Error(
		"Field must be one of: enabled, title, body, footer, color, thumbnail, image, mention, separator.",
	);
}

function showTemplate(template) {
	return [
		`## ${template.eventType} Template`,
		`**Enabled:** ${template.enabled ? "yes" : "no"}`,
		`**Title:** ${template.title || "(none)"}`,
		`**Body:**\n${template.body || "(empty)"}`,
		`**Footer:** ${template.footer || "(none)"}`,
		`**Color:** ${template.color || "(default)"}`,
		`**Thumbnail:** ${template.thumbnailUrl || "(none)"}`,
		`**Image:** ${template.imageUrl || "(none)"}`,
		`**Mention:** ${template.mentionMode}`,
		`**Separator before footer:** ${template.showSeparator ? "yes" : "no"}`,
	].join("\n");
}

module.exports = {
	commandId: "1ac2f938-a488-4684-aa9e-eecf423db498",
	name: "message",
	description: "Edit or preview boost notification messages",
	aliases: ["messages", "template"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const { config, templates, rules } = await ensureGuildData(
				prisma,
				guild.id,
			);
			const map = templateMap(templates);
			let action = String(args[0] || "list").toLowerCase();
			let eventArg = args[1];
			let rest = args.slice(2);

			if (BOOST_EVENTS.includes(parseEvent(action))) {
				eventArg = args[0];
				action = "set";
				rest = args.slice(1);
			}

			if (action === "list") {
				return reply(
					message,
					`## Boost Messages\n${templates.map((template) => templateLine(template)).join("\n")}\n\n-# Use \`c.boost message show <event>\`, \`set <event> <field> <value>\`, \`reset <event>\`, or \`preview <event>\`.`,
					0xf47fff,
				);
			}

			if (action === "show") {
				const eventType = parseEvent(eventArg);
				if (!BOOST_EVENTS.includes(eventType)) {
					return fail(
						message,
						`## Unknown Event\nUse one of: ${BOOST_EVENTS.join(", ")}.`,
					);
				}
				return reply(
					message,
					showTemplate(map[eventType]),
					0xf47fff,
				);
			}

			if (action === "reset") {
				const eventType = parseEvent(eventArg);
				if (!BOOST_EVENTS.includes(eventType)) {
					return fail(
						message,
						`## Unknown Event\nUse one of: ${BOOST_EVENTS.join(", ")}.`,
					);
				}
				const template = await resetTemplate(
					prisma,
					guild.id,
					eventType,
				);
				return ok(
					message,
					`## Message Reset\n${templateLine(template)}`,
				);
			}

			if (action === "set" || action === "edit") {
				const eventType = parseEvent(eventArg);
				if (!BOOST_EVENTS.includes(eventType)) {
					return fail(
						message,
						`## Unknown Event\nUse one of: ${BOOST_EVENTS.join(", ")}.`,
					);
				}
				const field = rest[0];
				const value = rest.slice(1).join(" ");
				if (!field || !value) {
					return fail(
						message,
						"## Missing Value\nUse `c.boost message set <event> <field> <value>`.",
					);
				}
				let patch;
				try {
					patch = fieldPatch(field, value);
				} catch (err) {
					return fail(message, `## Invalid Value\n${err.message}`);
				}
				const template = await updateTemplate(
					prisma,
					guild.id,
					eventType,
					patch,
				);
				return ok(
					message,
					`## Message Updated\n${templateLine(template)}\n\n-# Preview with \`c.boost message preview ${eventType}\`.`,
				);
			}

			if (action === "preview") {
				const eventType = parseEvent(eventArg);
				if (!BOOST_EVENTS.includes(eventType)) {
					return fail(
						message,
						`## Unknown Event\nUse one of: ${BOOST_EVENTS.join(", ")}.`,
					);
				}
				const roleArg = rest[0];
				let role = roleArg ? await resolveRole(guild, roleArg) : null;
				if (roleArg && !role) {
					return fail(message, "## Invalid Role\nMention a role to preview with.");
				}
				const defaultRule =
					rules.find(
						(rule) =>
							rule.type === RULE_TYPES.ACTIVE && rule.enabled,
					) ||
					rules.find(
						(rule) =>
							rule.type === RULE_TYPES.MILESTONE && rule.enabled,
					);
				if (!role && defaultRule) {
					role = guild.roles.cache.get(defaultRule.roleId) || null;
				}
				const state =
					(await prisma.memberBoostStreak.findUnique({
						where: {
							guildId_userId: {
								guildId: guild.id,
								userId: message.author.id,
							},
						},
					})) || baseState(guild.id, message.author.id);
				const milestoneRule = rules.find(
					(rule) =>
						rule.type === RULE_TYPES.MILESTONE && rule.enabled,
				);
				const context = buildContext({
					guild,
					member: message.member,
					state,
					config,
					role,
					eventType,
					milestoneDays: milestoneRule?.thresholdDays,
					grantedRoles: role ? [`${roleMention(role.id)}`] : [],
					removedRoles:
						eventType === "role_remove" && role
							? [`${roleMention(role.id)}`]
							: [],
				});
				const payload = renderBoostMessage(map[eventType], context);
				return message.reply(payload);
			}

			return fail(
				message,
				"## Unknown Action\nUse `list`, `show`, `set`, `reset`, or `preview`.",
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
