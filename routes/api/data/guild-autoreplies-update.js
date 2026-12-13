const db = require("../../../db");
const { guard } = require("../../../lib/dashboardGuard");
const { withPrismaHttp } = require("../../../lib/prismaHttp");
const replies = require("../../../lib/autoreply");
const { neuterPings } = require("../../../lib/publicText");

module.exports = {
	path: "/api/data/guild-autoreplies-update",
	method: "post",
	async handler(req, res) {
		const guildId = await guard(req, res);
		if (!guildId) return;
		return withPrismaHttp(res, async () => {
			const { action, id, trigger, response, matchMode } = req.body || {};
			if (action === "delete") {
				if (!id) return res.status(400).json({ ok: false, error: "missing id" });
				await db.prisma.autoReply.deleteMany({ where: { id, guildId } });
				replies.invalidateReplies(guildId);
				return res.json({ ok: true });
			}
			if (action === "toggle") {
				const row = await db.prisma.autoReply.findFirst({ where: { id, guildId } });
				if (!row) return res.status(404).json({ ok: false, error: "not found" });
				const saved = await db.prisma.autoReply.update({
					where: { id },
					data: { enabled: !row.enabled },
				});
				replies.invalidateReplies(guildId);
				return res.json({ ok: true, row: saved });
			}
			const parsed = replies.parseAutoReply(
				[
					matchMode === "exact" ? "--exact" : matchMode === "starts" ? "--starts" : "",
					`${trigger || ""} | ${response || ""}`,
				].filter(Boolean),
			);
			if (parsed.error) {
				return res.status(400).json({ ok: false, error: "need a trigger and a response" });
			}
			const count = await db.prisma.autoReply.count({ where: { guildId } });
			if (count >= 25) return res.status(400).json({ ok: false, error: "limit reached" });
			const row = await db.prisma.autoReply.create({
				data: {
					guildId,
					trigger: parsed.trigger,
					response: neuterPings(parsed.response),
					matchMode: parsed.matchMode,
				},
			});
			replies.invalidateReplies(guildId);
			return res.json({ ok: true, row });
		});
	},
};
