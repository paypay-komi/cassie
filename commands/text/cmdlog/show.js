const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "show",
	parent: "cmdlog",
	description: "Show log settings.",
	slash: false,
	dmUse: false,

	async execute(message) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const row = await runtime.loadConfig(message.client, message.guildId);
		const cfg = runtime.bag(row, "logging");
		return message.reply(buildMessage([
			"**server log**",
			cfg.channelId ? `Channel: <#${cfg.channelId}>` : "No log channel yet.",
			`Ignored channels: ${(cfg.ignoreChannels || []).length} · roles: ${(cfg.ignoreRoles || []).length}`,
			"Cassie logs her own prefix commands here. Discord does not send other bots' slash commands to her.",
			"Kinds default to on. `cmdlog off member_join` turns one off.",
		].join("\n")));
	},
};
