const runtime = require("../../../lib/serverops/runtime");
const counters = require("../../../lib/serverops/counters");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny, channelId: guildChannel, roleId: guildRole } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "add",
	parent: "counters",
	description: "Add a counter.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const channelId = guildChannel(message, args[0]);
		if (!channelId) return message.reply(buildMessage("Usage: `counters add #channel members`."));
		const kind = (args[1] || "").toLowerCase();
		if (!counters.ALL_KINDS.includes(kind) || kind === "goal" || kind === "static") {
			return message.reply(buildMessage(`Pick a stat kind: ${[...counters.BASIC_KINDS, ...counters.ADVANCED_KINDS].join(", ")}.`));
		}
		const roleId = guildRole(message, args[2]);
		if ((kind === "with_role" || kind === "without_role") && !roleId) {
			return message.reply(buildMessage("That kind needs a role: `counters add #channel with_role @role`."));
		}
		await prisma.serveropsCounter.upsert({
			where: { guildId_channelId: { guildId: message.guildId, channelId } },
			create: { guildId: message.guildId, channelId, kind, roleId, template: `{count} ${kind.replaceAll("_", " ")}` },
			update: { kind, roleId, enabled: true },
		});
		return message.reply(buildMessage("Counter saved. Online counts only see presences Discord already shares."));
	},
};
