const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "remove",
	parent: "autoreact",
	description: "Remove an auto-react rule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsAutoReact.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === args[0] || item.id.endsWith(args[0] || ""));
		if (!row) return message.reply(buildMessage("Name a short id from `autoreact list`."));
		await prisma.serveropsAutoReact.delete({ where: { id: row.id } });
		return message.reply(buildMessage("Reaction removed."));
	},
};
