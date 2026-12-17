const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "remove",
	parent: "macros",
	description: "Remove a macro.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const name = cleanName(args[0]);
		if (!name) return message.reply(buildMessage("Name the function."));
		const row = await prisma.serveropsFunction.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } });
		if (!row) return message.reply(buildMessage("That function is not in this server."));
		await prisma.serveropsFunction.delete({ where: { id: row.id } });
		return message.reply(buildMessage("Function removed."));
	},
};
