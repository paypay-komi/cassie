const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny, findByTail, roleId: guildRole } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000005-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "ping",
	parent: "alerts",
	description: "Set alert role ping.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const idTail = args[0];
		const rows = await prisma.serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = findByTail(rows, idTail);
		if (!row) return message.reply(buildMessage("Name an alert id from `alerts list`, or `add` a new one."));
		const roleId = guildRole(message, args[1]);
		if (!roleId) return message.reply(buildMessage("Name a role to ping."));
		await prisma.serveropsAlert.update({ where: { id: row.id }, data: { pingRoleId: roleId } });
		return message.reply(buildMessage("I'll ping that role when something new appears."));
	},
};
