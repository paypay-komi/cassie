const runtime = require("../../../lib/serverops/runtime");
const script = require("../../../lib/serverops/script");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000007-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "effect",
	parent: "scripts",
	description: "Set script effects.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const name = cleanName(args[0]);
		if (!name) return message.reply(buildMessage("Name the script. Letters, numbers, - and _ only."));
		const row = await prisma.serveropsScript.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } });
		if (!row) return message.reply(buildMessage("That script is not in this server."));
		const effects = script.parseEffects(args.slice(1).join(" "));
		await prisma.serveropsScript.update({ where: { id: row.id }, data: { effects } });
		return message.reply(buildMessage("Side effects saved. Roles, reacts, purge, redirect, and delete only run when the bot is allowed to."));
	},
};
