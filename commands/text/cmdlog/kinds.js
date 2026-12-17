const runtime = require("../../../lib/serverops/runtime");
const { LOG_KINDS } = require("../../../lib/serverops/logging");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "kinds",
	parent: "cmdlog",
	description: "List log kinds.",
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
			LOG_KINDS.join(", "),
		].join("\n")));
	},
};
