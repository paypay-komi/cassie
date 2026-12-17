const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000007-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "avatar",
	parent: "alerts",
	description: "Set alert avatar URL.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const idTail = args[0];
		const rows = await prisma.serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(buildMessage("Name an alert id from `alerts list`, or `add` a new one."));
		const url = /^https?:\/\//i.test(args[1] || "") ? args[1] : null;
		if (!url) return message.reply(buildMessage("Give an https avatar link."));
		await prisma.serveropsAlert.update({ where: { id: row.id }, data: { avatarUrl: url } });
		return message.reply(buildMessage("Custom avatar saved."));
	},
};
