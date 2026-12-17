const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "add",
	parent: "autoreact",
	description: "Add an auto-react rule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const emoji = args[0];
		const trigger = args.slice(1).join(" ").trim().toLowerCase().slice(0, 60);
		if (!emoji || !trigger) return message.reply(buildMessage("Usage: `autoreact add 👍 hello`."));
		const row = await prisma.serveropsAutoReact.create({ data: { guildId: message.guildId, emoji, trigger } });
		return message.reply(buildMessage(`I'll react ${emoji} when someone says **${trigger}**. Id \`${row.id.slice(-6)}\`.`));
	},
};
