const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { snowflake, deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "remove",
	parent: "counters",
	description: "Remove a counter.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const channelId = snowflake(args[0]);
		if (!channelId) return message.reply(buildMessage("Usage: `counters remove #channel`."));
		await prisma.serveropsCounter.deleteMany({ where: { guildId: message.guildId, channelId } });
		return message.reply(buildMessage("Counter removed."));
	},
};
