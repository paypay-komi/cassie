const { guard } = require("../../../lib/dashboardGuard");
const engine = require("../../../lib/webpanels/engine");
const { runCommand, runResult } = require("../../../lib/webpanels/runner");
const { PanelError, fail, SNOWFLAKE } = require("../../../lib/webpanels/fields");
const { parseMessageRef } = require("../../../lib/keepsake");

const MODES = new Set(["private", "quiet", "public"]);

module.exports = {
	path: "/api/data/guild-command-run",
	method: "post",
	handler: async (req, res) => {
		const guildId = await guard(req, res);
		if (!guildId) return;
		const { command, channelId, mode = "private", replyTo } = req.body || {};
		try {
			if (typeof command !== "string") fail("Enter a command to run.");
			if (!MODES.has(mode)) fail("Choose where the reply should go.");
			if (channelId != null && !SNOWFLAKE.test(String(channelId))) fail("Choose a valid channel.");
			let reference = null;
			if (replyTo) {
				reference = parseMessageRef(replyTo);
				if (!reference || reference.guildId !== guildId) fail("Paste a message link from this server.");
			}
			const ctx = await engine.buildContext(req, guildId);
			// Accept a pasted command that still has its prefix.
			let line = command.trim();
			for (const prefix of [ctx.prefix, "c."]) {
				if (line.startsWith(prefix)) {
					line = line.slice(prefix.length).trim();
					break;
				}
			}
			const run = await runCommand(ctx, line, { channelId: reference?.channelId || channelId || undefined, mode, reference });
			return res.json({ ok: true, executed: run.executed, ...runResult(run) });
		} catch (err) {
			if (err instanceof PanelError) return res.status(err.status).json({ ok: false, error: err.message });
			console.error("[guild-command-run]", err);
			return res.status(500).json({ ok: false, error: "Cassie could not run that command." });
		}
	},
};
