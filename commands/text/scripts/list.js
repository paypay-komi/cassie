const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "list",
	parent: "scripts",
	description: "List scripts.",
	slash: false,
	dmUse: false,

	async execute(message) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsScript.findMany({ where: { guildId: message.guildId }, take: 20 });
		if (!rows.length) return message.reply(buildMessage("No scripts yet. `scripts add hello say Hello {user}` creates one."));
		return message.reply(buildMessage(rows.map((row) => `**${row.name}**${row.nsfw ? " · nsfw" : ""}${row.cooldownSec ? ` · ${row.cooldownSec}s` : ""}`).join("\n")));
	},
};
