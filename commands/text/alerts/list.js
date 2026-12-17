const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "list",
	parent: "alerts",
	description: "List configured alerts.",
	slash: false,
	dmUse: false,

	async execute(message) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsAlert.findMany({ where: { guildId: message.guildId }, take: 20 });
		if (!rows.length) return message.reply(buildMessage("No alerts yet. `alerts kinds` shows what's supported."));
		const lines = rows.map((row) => `\`${row.id.slice(-6)}\` **${row.kind}** ${row.target} → <#${row.channelId}>${row.enabled ? "" : " · off"}`);
		return message.reply(buildMessage(lines.join("\n")));
	},
};
