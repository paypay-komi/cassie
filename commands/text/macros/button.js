const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000005-4d55-4a1e-9c31-0a6f8e2b11c7",
	name: "button",
	parent: "macros",
	description: "Attach a button key.",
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
		const buttonKey = cleanName(args[1]);
		if (!buttonKey) return message.reply(buildMessage("Usage: `macros button name key`. Put a button with custom id `serverops:fn:key` on a bot message."));
		await prisma.serveropsFunction.update({ where: { id: row.id }, data: { buttonKey } });
		return message.reply(buildMessage(`Button \`serverops:fn:${buttonKey}\` will run **${name}**. It does not grant extra powers.`));
	},
};
