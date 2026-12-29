const { roleMention } = require("discord.js");
const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	ensureGuildData,
	updateConfig,
	updateTemplate,
	resetTemplate,
	addRule,
	updateRule,
	deleteRule,
	resetGuildConfig,
	templateMap,
} = require("../../../lib/boost/config");
const {
	reconcileGuild,
	sweepGuild,
	retryGuild,
	syncMember,
	resetMemberStreak,
} = require("../../../lib/boost/service");
const { BOOST_EVENTS, RULE_TYPES } = require("../../../lib/boost/constants");
const { baseState } = require("../../../lib/boost/state");
const { buildContext } = require("../../../lib/boost/placeholders");
const { renderBoostMessage } = require("../../../lib/boost/renderer");
const { BoostError } = require("../../../lib/boost/errors");

const SNOWFLAKE_RE = /^\d{17,20}$/;

function bad(res, message, status = 400) {
	return res.status(status).json({ ok: false, error: message });
}

async function resolveChannel(guild, channelId) {
	if (!channelId) return null;
	return (
		guild.channels.cache.get(channelId) ||
		(await guild.channels.fetch(channelId).catch(() => null))
	);
}

module.exports = {
	path: "/api/data/guild-boost-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}
		const { guildId, action } = req.body || {};
		if (!guildId) return bad(res, "missing guildId");
		if (!action) return bad(res, "missing action");

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		const client = req.app?.locals?.client;
		const guild = client?.guilds?.cache?.get(guildId) || null;

		try {
			if (action === "config") {
				const patch = req.body.patch;
				if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
					return bad(res, "missing patch");
				}
				const config = await updateConfig(db.prisma, guildId, patch, {
					expectedVersion: req.body.version,
				});
				return res.json({ ok: true, config });
			}

			if (action === "template") {
				const eventType = req.body.eventType;
				if (!BOOST_EVENTS.includes(eventType)) {
					return bad(res, "invalid eventType");
				}
				const template = await updateTemplate(
					db.prisma,
					guildId,
					eventType,
					req.body.patch || {},
				);
				return res.json({ ok: true, template });
			}

			if (action === "template_reset") {
				const eventType = req.body.eventType;
				if (!BOOST_EVENTS.includes(eventType)) {
					return bad(res, "invalid eventType");
				}
				const template = await resetTemplate(
					db.prisma,
					guildId,
					eventType,
				);
				return res.json({ ok: true, template });
			}

			if (action === "rule_add") {
				const rule = await addRule(db.prisma, guildId, req.body.rule || {});
				return res.json({ ok: true, rule });
			}

			if (action === "rule_update") {
				if (!req.body.ruleId) return bad(res, "missing ruleId");
				const rule = await updateRule(
					db.prisma,
					guildId,
					req.body.ruleId,
					req.body.patch || {},
				);
				return res.json({ ok: true, rule });
			}

			if (action === "rule_delete") {
				if (!req.body.ruleId) return bad(res, "missing ruleId");
				const rule = await deleteRule(
					db.prisma,
					guildId,
					req.body.ruleId,
				);
				return res.json({ ok: true, rule });
			}

			if (action === "reset") {
				const result = await resetGuildConfig(
					db.prisma,
					guildId,
					req.body.scope || "settings",
				);
				return res.json({ ok: true, ...result });
			}

			if (action === "test") {
				if (!guild) return bad(res, "guild not available", 503);
				const { config, templates, rules } = await ensureGuildData(
					db.prisma,
					guildId,
				);
				const eventType = BOOST_EVENTS.includes(req.body.eventType)
					? req.body.eventType
					: "start";
				const roleId =
					req.body.roleId ||
					rules.find(
						(rule) => rule.type === RULE_TYPES.ACTIVE && rule.enabled,
					)?.roleId ||
					rules.find(
						(rule) => rule.type === RULE_TYPES.MILESTONE && rule.enabled,
					)?.roleId;
				const role = roleId
					? guild.roles.cache.get(roleId) || null
					: null;
				const member =
					(await guild.members
						.fetch(req.session.user.id)
						.catch(() => null)) || guild.members.me;
				const state =
					(await db.prisma.memberBoostStreak.findUnique({
						where: {
							guildId_userId: {
								guildId,
								userId: req.session.user.id,
							},
						},
					})) || baseState(guildId, req.session.user.id);
				const milestoneRule = rules.find(
					(rule) => rule.type === RULE_TYPES.MILESTONE && rule.enabled,
				);
				const context = buildContext({
					guild,
					member,
					user: req.session.user,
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
				const channel = await resolveChannel(guild, config.channelId);
				if (!channel || !channel.isTextBased()) {
					return bad(res, "notification channel is not configured");
				}
				const sent = await channel.send(payload);
				return res.json({
					ok: true,
					messageId: sent.id,
					channelId: sent.channelId,
				});
			}

			if (action === "sync") {
				if (!guild) return bad(res, "guild not available", 503);
				if (req.body.userId) {
					const userId = String(req.body.userId);
					if (!SNOWFLAKE_RE.test(userId)) return bad(res, "invalid userId");
					const result = await syncMember({ client, guild, userId });
					if (result.ok === false) {
						return bad(res, result.error || "sync failed");
					}
					return res.json({ ok: true, result });
				}
				const result = await reconcileGuild({
					client,
					guild,
					full: true,
				});
				return res.json({ ok: true, result });
			}

			if (action === "streak_reset") {
				if (!guild) return bad(res, "guild not available", 503);
				const userId = String(req.body.userId || "");
				if (!SNOWFLAKE_RE.test(userId)) return bad(res, "invalid userId");
				const result = await resetMemberStreak({ client, guild, userId });
				if (!result.ok) return bad(res, result.error || "reset failed");
				return res.json({ ok: true, result });
			}

			if (action === "reconcile") {
				if (!guild) return bad(res, "guild not available", 503);
				const result = await reconcileGuild({
					client,
					guild,
					full: true,
				});
				return res.json({ ok: true, result });
			}

			if (action === "sweep") {
				if (!guild) return bad(res, "guild not available", 503);
				const result = await sweepGuild({ client, guild });
				return res.json({ ok: true, result });
			}

			if (action === "retry") {
				if (!guild) return bad(res, "guild not available", 503);
				const result = await retryGuild({ client, guild });
				return res.json({ ok: true, result });
			}

			return bad(res, "unknown action");
		} catch (err) {
			if (err instanceof BoostError) {
				return bad(res, err.message, err.status || 400);
			}
			console.error("[guild-boost-update]", err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
