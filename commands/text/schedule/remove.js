const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c9",
	name: "remove",
	parent: "schedule",
	description: "Remove a schedule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsSchedule.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id.endsWith(args[0] || "") || item.id === args[0]);
		if (!row) return message.reply(buildMessage("Name a short id from `schedule list`."));
		await prisma.serveropsSchedule.delete({ where: { id: row.id } });
		return message.reply(buildMessage("Schedule cleared."));
	},
};
