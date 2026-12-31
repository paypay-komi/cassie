const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "run",
	parent: "macros",
	description: "Run a macro.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const prisma = message.client.db.prisma;
		const name = cleanName(args[0]);
		if (!name) return require("./list").execute(message, args);
		const row = await prisma.serveropsFunction.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } }).catch(() => null);
		if (!row?.enabled) return message.reply(buildMessage("That function is not saved here."));
		const result = await runtime.runFunction(message, row);
		if (!result.ok) return message.reply(buildMessage(`That function failed (${result.error}).`));
		return message.reply(buildMessage((result.messages.join("\n") || "Done.").slice(0, 1800)));
	},
};
