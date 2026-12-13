const { requireGuildAccess } = require("../../../lib/guildGuard");

async function guard(req, res) {
	if (!req.session?.user) {
		res.status(401).json({ ok: false, error: "unauthorized" });
		return null;
	}
	const guildId = req.query.guildId || req.body?.guildId;
	if (!guildId) {
		res.status(400).json({ ok: false, error: "missing guildId" });
		return null;
	}
	const result = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
	if (!result.ok) {
		res.status(result.status).json({ ok: false, error: result.error });
		return null;
	}
	return guildId;
}

module.exports = { guard };
