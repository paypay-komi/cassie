const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const {
	ensureGuildData,
	templateMap,
} = require("../../../lib/boost/config");
const { BOOST_EVENTS, RULE_TYPES } = require("../../../lib/boost/constants");
const { baseState } = require("../../../lib/boost/state");
const { buildContext } = require("../../../lib/boost/placeholders");
const { renderBoostMessage } = require("../../../lib/boost/renderer");
const {
	ok,
	fail,
	parseEvent,
	resolveChannel,
	resolveRole,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "cedb2935-ed89-4a2e-926d-cab284f8e1d6",
	name: "test",
	description: "Send a test boost notification",
	aliases: ["preview"],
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
			const eventType = parseEvent(args[0] || "start");
			if (!BOOST_EVENTS.includes(eventType)) {
				return fail(
					message,
					`## Unknown Event\nUse one of: ${BOOST_EVENTS.join(", ")}.`,
				);
			}
			const roleArg = args[1];
			let role = roleArg ? await resolveRole(guild, roleArg) : null;
			if (roleArg && !role) {
				return fail(message, "## Invalid Role\nMention a role to test with.");
			}
			const defaultRule =
				rules.find(
					(rule) => rule.type === RULE_TYPES.ACTIVE && rule.enabled,
				) ||
				rules.find(
					(rule) => rule.type === RULE_TYPES.MILESTONE && rule.enabled,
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
				(rule) => rule.type === RULE_TYPES.MILESTONE && rule.enabled,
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
			const payload = renderBoostMessage(
				templateMap(templates)[eventType],
				context,
			);

			const target =
				(await resolveChannel(guild, config.channelId)) || message.channel;
			if (!target || !target.isTextBased()) {
				return fail(
					message,
					"## No Test Channel\nSet a boost channel with `c.boost channel #channel`.",
				);
			}
			await target.send(payload);
			return ok(
				message,
				`## Test Sent\nA **${eventType}** preview was sent to ${target}.`,
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
