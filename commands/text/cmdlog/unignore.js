const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { snowflake, deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000007-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "unignore",
	parent: "cmdlog",
	description: "Stop ignoring a channel or role.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const type = args[0];
		const id = snowflake(args[1]);
		if ((type !== "channel" && type !== "role") || !id) {
			return message.reply(buildMessage("Usage: `cmdlog unignore channel #channel` or `cmdlog unignore role @role`."));
		}
		const list = type === "channel" ? "ignoreChannels" : "ignoreRoles";
		await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => {
			const set = new Set(cfg[list] || []);
			set.delete(id);
			cfg[list] = [...set];
			return cfg;
		});
		return message.reply(buildMessage("Ignore list updated. Those stay out of the log."));
	},
};
