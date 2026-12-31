const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny, channelId: guildChannel, roleId: guildRole } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000006-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "ignore",
	parent: "cmdlog",
	description: "Ignore a channel or role.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const type = args[0];
		const id = type === "role" ? guildRole(message, args[1]) : guildChannel(message, args[1]);
		if ((type !== "channel" && type !== "role") || !id) {
			return message.reply(buildMessage("Usage: `cmdlog ignore channel #channel` or `cmdlog ignore role @role`."));
		}
		const list = type === "channel" ? "ignoreChannels" : "ignoreRoles";
		await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => {
			const set = new Set(cfg[list] || []);
			set.add(id);
			cfg[list] = [...set];
			return cfg;
		});
		return message.reply(buildMessage("Ignore list updated. Those stay out of the log."));
	},
};
