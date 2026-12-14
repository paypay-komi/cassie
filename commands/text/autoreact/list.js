const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "list",
	parent: "autoreact",
	description: "List auto-react rules.",
	slash: false,
	dmUse: false,

	async execute(message) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsAutoReact.findMany({ where: { guildId: message.guildId }, take: 20 });
		if (!rows.length) return message.reply(buildMessage("No auto-reactions yet."));
		return message.reply(buildMessage(rows.map((row) => `\`${row.id.slice(-6)}\` ${row.emoji} **${row.trigger}**`).join("\n")));
	},
};
