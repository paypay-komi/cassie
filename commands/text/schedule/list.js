const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c9",
	name: "list",
	parent: "schedule",
	description: "List schedules.",
	slash: false,
	dmUse: false,

	async execute(message) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const rows = await prisma.serveropsSchedule.findMany({ where: { guildId: message.guildId }, take: 15 });
		if (!rows.length) return message.reply(buildMessage("No schedules yet."));
		return message.reply(buildMessage(rows.map((row) => `\`${row.id.slice(-6)}\` ${row.intervalMin ? `every ${row.intervalMin}m` : `week ${row.weekdays.join(",")}`} · ${(row.channelIds || []).length} channels`).join("\n")));
	},
};
