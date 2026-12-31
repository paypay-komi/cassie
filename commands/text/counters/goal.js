const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny, channelId: guildChannel } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "goal",
	parent: "counters",
	description: "Set a counter goal.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const channelId = guildChannel(message, args[0]);
		if (!channelId) return message.reply(buildMessage("Usage: `counters goal #channel 100,250,500`."));
		const milestones = String(args[1] || "").split(",").map((n) => Number(n.trim())).filter((n) => n > 0);
		if (!milestones.length) return message.reply(buildMessage("Usage: `counters goal #channel 100,250,500`."));
		await prisma.serveropsCounter.upsert({
			where: { guildId_channelId: { guildId: message.guildId, channelId } },
			create: { guildId: message.guildId, channelId, kind: "goal", milestones, template: "{count}/{goal} members" },
			update: { kind: "goal", milestones, template: "{count}/{goal} members", enabled: true },
		});
		return message.reply(buildMessage("Goal counter will advance to the next milestone."));
	},
};
