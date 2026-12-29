const { guard } = require("../../../lib/dashboardGuard");
const engine = require("../../../lib/webpanels/engine");
const { listCommands } = require("../../../lib/webpanels/catalog");
const { defaultChannel } = require("../../../lib/webpanels/runner");
const { PanelError } = require("../../../lib/webpanels/fields");

module.exports = {
	path: "/api/data/guild-command-catalog",
	method: "get",
	handler: async (req, res) => {
		const guildId = await guard(req, res);
		if (!guildId) return;
		try {
			const ctx = await engine.buildContext(req, guildId);
			const channel = ctx.member ? defaultChannel(ctx.guild, ctx.member, ctx.guild.members.me) : null;
			const econ = await ctx.prisma.guildEconomy.findUnique({ where: { guildId }, select: { economyChannel: true } }).catch(() => null);
			const economyChannel = econ?.economyChannel?.replace(/[<#>]/g, "") || null;
			return res.json({
				economyChannel,
				ok: true,
				prefix: ctx.prefix,
				member: Boolean(ctx.member),
				defaultChannel: channel?.id || null,
				commands: await listCommands(ctx),
			});
		} catch (err) {
			if (err instanceof PanelError) return res.status(err.status).json({ ok: false, error: err.message });
			console.error("[guild-command-catalog]", err);
			return res.status(500).json({ ok: false, error: "Could not load commands." });
		}
	},
};
