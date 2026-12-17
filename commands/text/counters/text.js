const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { snowflake, deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000005-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "text",
	parent: "counters",
	description: "Set the name template.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		const channelId = snowflake(args[0]);
		if (!channelId) return message.reply(buildMessage("Usage: `counters text #channel {count} online`."));
		const template = args.slice(1).join(" ").slice(0, 100);
		if (!template.includes("{count}") && !template.includes("{goal}")) {
			return message.reply(buildMessage("Include `{count}` or `{goal}` so the name can change."));
		}
		await prisma.serveropsCounter.upsert({
			where: { guildId_channelId: { guildId: message.guildId, channelId } },
			create: { guildId: message.guildId, channelId, kind: "static", template, count: 0 },
			update: { template },
		});
		return message.reply(buildMessage("Static name saved. `counters set #channel 3` changes {count}."));
	},
};
