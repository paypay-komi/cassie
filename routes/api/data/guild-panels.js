const { guard } = require("../../../lib/dashboardGuard");
const { pages } = require("../../../lib/webpanels");
const engine = require("../../../lib/webpanels/engine");
const { PanelError } = require("../../../lib/webpanels/fields");

module.exports = {
	path: "/api/data/guild-panels",
	method: "get",
	handler: async (req, res) => {
		const guildId = await guard(req, res);
		if (!guildId) return;
		const page = pages.get(String(req.query.page || ""));
		if (!page) return res.status(404).json({ ok: false, error: "Unknown page." });
		try {
			const ctx = await engine.buildContext(req, guildId);
			if (req.query.section) {
				const section = page.sections.find((s) => s.id === req.query.section);
				if (!section || (section.visible && !(await section.visible(ctx)))) return res.status(404).json({ ok: false, error: "Unknown section." });
				return res.json({ ok: true, section: await engine.describeSection(section, ctx) });
			}
			return res.json({ ok: true, ...(await engine.loadPage(page, ctx)) });
		} catch (err) {
			if (err instanceof PanelError) return res.status(err.status).json({ ok: false, error: err.message });
			console.error("[guild-panels]", err);
			return res.status(500).json({ ok: false, error: "Could not load these settings." });
		}
	},
};
