const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { snowflake, deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "channel",
	parent: "cmdlog",
	description: "Set the log channel.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const id = snowflake(args[0]) || message.channelId;
		await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => ({ ...cfg, channelId: id }));
		return message.reply(buildMessage(`Logs will go to <#${id}>.`));
	},
};
