const runtime = require("../../lib/serverops/runtime");
const { LOG_KINDS } = require("../../lib/serverops/logging");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c2",
	name: "solog",
	aliases: ["pawlog"],
	description: "Burrow logs for joins, roles, voice, channels, and mod paws.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "show").toLowerCase();
		if (action === "show" || action === "kinds") {
			const row = await runtime.loadConfig(message.client, message.guildId);
			const cfg = runtime.bag(row, "logging");
			return message.reply(hop([
				"🐰 **Burrow log**",
				cfg.channelId ? `Channel: <#${cfg.channelId}>` : "No log channel yet.",
				`Ignored channels: ${(cfg.ignoreChannels || []).length} · roles: ${(cfg.ignoreRoles || []).length}`,
				"Cassie logs her own prefix commands here. Discord does not send other bots' slash commands to her.",
				action === "kinds" ? LOG_KINDS.join(", ") : "Kinds default to on. `solog off member_join` naps one.",
			].join("\n"), { egg: true }));
		}
		if (action === "channel") {
			const id = snowflake(args[1]) || message.channelId;
			await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => ({ ...cfg, channelId: id }));
			return message.reply(hop(`🐰 Logs will hop into <#${id}>.`, { egg: true }));
		}
		if (action === "on" || action === "off") {
			const kind = args[1];
			if (kind !== "all" && !LOG_KINDS.includes(kind)) return message.reply(hop("🥕 Name a log kind, or `all`. `solog kinds` lists them."));
			await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => {
				cfg.kinds = { ...(cfg.kinds || {}) };
				if (kind === "all") {
					for (const item of LOG_KINDS) cfg.kinds[item] = action === "on";
				} else cfg.kinds[kind] = action === "on";
				return cfg;
			});
			return message.reply(hop(`🐰 ${kind} is ${action === "on" ? "watching" : "napping"}.`, { egg: true }));
		}
		if (action === "ignore" || action === "unignore") {
			const type = args[1];
			const id = snowflake(args[2]);
			if ((type !== "channel" && type !== "role") || !id) {
				return message.reply(hop("🥕 Usage: `solog ignore channel #channel` or `solog ignore role @role`."));
			}
			const list = type === "channel" ? "ignoreChannels" : "ignoreRoles";
			await runtime.mergeConfig(message.client, message.guildId, "logging", (cfg) => {
				const set = new Set(cfg[list] || []);
				if (action === "ignore") set.add(id);
				else set.delete(id);
				cfg[list] = [...set];
				return cfg;
			});
			return message.reply(hop("🐰 Ignore list updated. Those paws stay out of the log.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `solog channel`, `on`, `off`, `ignore`, or `kinds`."));
	},
};
