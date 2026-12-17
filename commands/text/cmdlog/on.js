const runtime = require("../../../lib/serverops/runtime");
const { LOG_KINDS } = require("../../../lib/serverops/logging");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000004-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "on",
	parent: "cmdlog",
	description: "Enable a log kind.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const kind = args[0];
		if (kind !== "all" && !LOG_KINDS.includes(kind)) return message.reply(buildMessage("Name a log kind, or `all`. `cmdlog kinds` lists them."));
		await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => {
			cfg.kinds = { ...(cfg.kinds || {}) };
			if (kind === "all") {
				for (const item of LOG_KINDS) cfg.kinds[item] = true;
			} else cfg.kinds[kind] = true;
			return cfg;
		});
		return message.reply(buildMessage(`${kind} is watching.`));
	},
};
