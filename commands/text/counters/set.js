const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { snowflake, deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000006-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "set",
	parent: "counters",
	description: "Set the counter value.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const channelId = snowflake(args[0]);
		if (!channelId) return message.reply(buildMessage("Usage: `counters set #channel 3`."));
		const count = Number(args[1]);
		if (!Number.isFinite(count)) return message.reply(buildMessage("Usage: `counters set #channel 3`."));
		await prisma.serveropsCounter.updateMany({ where: { guildId: message.guildId, channelId }, data: { count: Math.max(0, Math.floor(count)) } });
		return message.reply(buildMessage("Count updated."));
	},
};
