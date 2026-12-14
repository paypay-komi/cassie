const runtime = require("../../../lib/serverops/runtime");
const counters = require("../../../lib/serverops/counters");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "list",
	parent: "counters",
	description: "List counters.",
	slash: false,
	dmUse: false,

	async execute(message) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsCounter.findMany({ where: { guildId: message.guildId } });
		if (!rows.length) return message.reply(buildMessage(`No counters yet. Kinds: ${counters.ALL_KINDS.join(", ")}.`));
		return message.reply(buildMessage(rows.map((row) => `<#${row.channelId}> **${row.kind}** \`${row.template}\``).join("\n")));
	},
};
