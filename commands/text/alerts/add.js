const runtime = require("../../../lib/serverops/runtime");
const alerts = require("../../../lib/serverops/alerts");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny, channelId: guildChannel } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "add",
	parent: "alerts",
	description: "Add or update an alert.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const kind = (args[0] || "").toLowerCase();
		const target = args[1];
		const channelId = args[2] ? guildChannel(message, args[2]) : message.channelId;
		if (alerts.SKIPPED[kind]) return message.reply(buildMessage(`${alerts.SKIPPED[kind]}`));
		if (!alerts.SUPPORTED.includes(kind) || !target) {
			return message.reply(buildMessage("Usage: `alerts add youtube|kick|bluesky|reddit|anime|animenews|recommend|critter <target> #channel`."));
		}
		if (!channelId) return message.reply(buildMessage("Mention a channel in this server."));
		const row = await prisma.serveropsAlert.upsert({
			where: { guildId_kind_target: { guildId: message.guildId, kind, target: target.slice(0, 120) } },
			create: { guildId: message.guildId, kind, target: target.slice(0, 120), channelId },
			update: { channelId, enabled: true },
		});
		return message.reply(buildMessage(`Alert \`${row.id.slice(-6)}\` is watching **${kind}** ${target}.`));
	},
};
