const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "list",
	parent: "macros",
	description: "List macros.",
	slash: false,
	dmUse: false,

	async execute(message) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsFunction.findMany({ where: { guildId: message.guildId }, take: 20 });
		if (!rows.length) return message.reply(buildMessage("No functions yet. `macros add greet send Hello {user}` creates one."));
		return message.reply(buildMessage(rows.map((row) => `**${row.name}**${row.buttonKey ? ` · button ${row.buttonKey}` : ""}`).join("\n")));
	},
};
