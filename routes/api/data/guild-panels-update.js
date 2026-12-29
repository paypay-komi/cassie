const { guard } = require("../../../lib/dashboardGuard");
const { pages } = require("../../../lib/webpanels");
const engine = require("../../../lib/webpanels/engine");
const { PanelError } = require("../../../lib/webpanels/fields");

module.exports = {
	path: "/api/data/guild-panels-update",
	method: "post",
	handler: async (req, res) => {
		const guildId = await guard(req, res);
		if (!guildId) return;
		const body = req.body || {};
		const page = pages.get(String(body.page || ""));
		if (!page) return res.status(404).json({ ok: false, error: "Unknown page." });
		try {
			const ctx = await engine.buildContext(req, guildId);
			const result = await engine.applyWrite(page, ctx, body);
			return res.json({ ok: true, ...result });
		} catch (err) {
			if (err instanceof PanelError) return res.status(err.status).json({ ok: false, error: err.message });
			if (err?.code === "P2002") return res.status(409).json({ ok: false, error: "An entry like that already exists." });
			if (err?.name?.startsWith?.("DiscordAPIError")) {
				return res.status(502).json({ ok: false, error: `Discord refused that change: ${err.message}` });
			}
			console.error(`[guild-panels-update] ${body.page}/${body.section}:`, err);
			return res.status(500).json({ ok: false, error: "Something went wrong while saving that change." });
		}
	},
};
