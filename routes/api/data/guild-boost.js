const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	ensureGuildData,
} = require("../../../lib/boost/config");
const { getGuildHealth, getTrackedMembers } = require("../../../lib/boost/service");
const {
	BOOST_EVENTS,
	RULE_TYPES,
	NOTIFICATION_MODES,
	STACK_POLICIES,
	RETENTION_POLICIES,
	MENTION_MODES,
	MAX_GRACE_DAYS,
	MAX_THRESHOLD_DAYS,
	MAX_RULES,
} = require("../../../lib/boost/constants");
const { PLACEHOLDERS } = require("../../../lib/boost/placeholders");

module.exports = {
	path: "/api/data/guild-boost",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}
		const guildId = req.query.guildId;
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}
		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		try {
			const { config, templates, rules } = await ensureGuildData(
				db.prisma,
				guildId,
			);
			const [health, tracked] = await Promise.all([
				getGuildHealth(db.prisma, guildId),
				getTrackedMembers(db.prisma, guildId, 50),
			]);
			const eventOrder = new Map(
				BOOST_EVENTS.map((eventType, index) => [eventType, index]),
			);
			return res.json({
				ok: true,
				config,
				templates: templates.sort(
					(a, b) =>
						(eventOrder.get(a.eventType) ?? 99) -
						(eventOrder.get(b.eventType) ?? 99),
				),
				rules: rules.sort(
					(a, b) =>
						a.type.localeCompare(b.type) ||
						a.thresholdDays - b.thresholdDays ||
						b.priority - a.priority,
				),
				health,
				tracked,
				meta: {
					events: BOOST_EVENTS,
					ruleTypes: Object.values(RULE_TYPES),
					notificationModes: NOTIFICATION_MODES,
					stackPolicies: STACK_POLICIES,
					retentionPolicies: RETENTION_POLICIES,
					mentionModes: MENTION_MODES,
					maxGraceDays: MAX_GRACE_DAYS,
					maxThresholdDays: MAX_THRESHOLD_DAYS,
					maxRules: MAX_RULES,
					placeholders: PLACEHOLDERS,
				},
			});
		} catch (err) {
			console.error("[guild-boost]", err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
