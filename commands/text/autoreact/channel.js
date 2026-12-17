const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { snowflake, deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "channel",
	parent: "autoreact",
	description: "Limit an auto-react to channels.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsAutoReact.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === args[0] || item.id.endsWith(args[0] || ""));
		if (!row) return message.reply(buildMessage("Name a short id from `autoreact list`."));
		const id = snowflake(args[1]);
		if (!id) return message.reply(buildMessage("Mention a channel."));
		const list = [...new Set([...(row.channelIds || []), id])];
		await prisma.serveropsAutoReact.update({ where: { id: row.id }, data: { channelIds: list } });
		return message.reply(buildMessage("Limit saved. Empty lists mean the whole server."));
	},
};
