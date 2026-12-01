const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const engine = require("../../../lib/deletedMessageLog");

module.exports = {
	path: "/api/data/guild-logs-test",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}
		const { guildId, id } = req.body || {};
		if (!guildId || !id) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		const client = req.app?.locals?.client;
		try {
			const destination = await db.prisma.guildLogDestination.findFirst({
				where: { id, guildId },
			});
			if (!destination) {
				return res.status(404).json({ ok: false, error: "not found" });
			}
			if (!destination.channelId) {
				return res
					.status(400)
					.json({ ok: false, error: "Set a channel for this destination first." });
			}
			const sent = await engine.sendTest(client, destination);
			if (!sent) {
				return res
					.status(400)
					.json({ ok: false, error: "Could not post to that channel (check permissions)." });
			}
			return res.json({ ok: true });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
