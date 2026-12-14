const runtime = require("../../lib/serverops/runtime");
const filters = require("../../lib/serverops/filters");
const cache = require("../../lib/serverops/cache");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c1",
	name: "sofilter",
	aliases: ["pawfilter"],
	description: "Burrow filters for emoji spam, profanity, phishing, invites, and special channels.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "show").toLowerCase();
		const guildId = message.guildId;
		if (action === "show") {
			const row = await runtime.loadConfig(message.client, guildId);
			const cfg = runtime.bag(row, "automod");
			const lines = [
				"🐰 **Burrow filters**",
				`Emoji spam: ${cfg.emoji?.enabled ? `on (${cfg.emoji.threshold || 6})` : "off"}`,
				`Profanity preset: ${cfg.profanity?.enabled ? "on" : "off"}`,
				`Phishing: ${cfg.phishing?.enabled ? "on" : "off"}`,
				`Invites: ${cfg.invites?.enabled ? "on" : "off"} · allies ${(cfg.invites?.alliedGuildIds || []).length}`,
				`Special channels: ${(cfg.channels || []).length}`,
				`Prefix-free: ${(cfg.prefixFree || []).map((id) => `<#${id}>`).join(", ") || "none"}`,
			];
			return message.reply(hop(lines.join("\n"), { egg: true }));
		}
		if (action === "emoji" || action === "profanity" || action === "phish") {
			const on = args[1] !== "off";
			const key = action === "phish" ? "phishing" : action;
			await runtime.mergeConfig(message.client, guildId, "automod", (cfg) => {
				cfg[key] = { ...(cfg[key] || {}), enabled: on };
				if (action === "emoji" && args[2]) cfg.emoji.threshold = filters.clamp(args[2], 6, 2, 80);
				if (action === "emoji" && args[3]) cfg.emoji.window = filters.clamp(args[3], 8, 2, 120);
				return cfg;
			});
			return message.reply(hop(`🐰 ${key} filter is ${on ? "awake" : "napping"}.`, { egg: true }));
		}
		if (action === "invite") {
			const sub = (args[1] || "on").toLowerCase();
			await runtime.mergeConfig(message.client, guildId, "automod", (cfg) => {
				cfg.invites = { allowOwn: true, alliedGuildIds: [], alliedCodes: [], channelAllow: [], roleAllow: [], ...(cfg.invites || {}) };
				if (sub === "on" || sub === "off") cfg.invites.enabled = sub !== "off";
				else if (sub === "ally") {
					const id = snowflake(args[3]);
					if (!id && args[2] !== "code") return cfg;
					if (args[2] === "guild" && id) cfg.invites.alliedGuildIds = [...new Set([...(cfg.invites.alliedGuildIds || []), id])];
					if (args[2] === "code" && args[3]) cfg.invites.alliedCodes = [...new Set([...(cfg.invites.alliedCodes || []), args[3].toLowerCase()])];
				} else if (sub === "channel" || sub === "role") {
					const id = snowflake(args[2]);
					const list = sub === "channel" ? "channelAllow" : "roleAllow";
					if (id) cfg.invites[list] = [...new Set([...(cfg.invites[list] || []), id])];
				} else if (sub === "strikes") {
					cfg.invites.timeoutStrikes = filters.clamp(args[2], 3, 1, 20);
					cfg.invites.timeoutSeconds = filters.clamp(args[3], 600, 30, 2419200);
					cfg.invites.enabled = true;
				}
				return cfg;
			});
			return message.reply(hop("🐰 Invite allow-list updated. Own burrow stays welcome; repeat hops can be timed out.", { egg: true }));
		}
		if (action === "channel") {
			const id = snowflake(args[1]);
			const mode = (args[2] || "").toLowerCase();
			if (!id || (mode !== "off" && !filters.CHANNEL_MODES.includes(mode))) {
				return message.reply(hop("🥕 Usage: `sofilter channel #channel images|videos|files|stickers|links|off`."));
			}
			await runtime.mergeConfig(message.client, guildId, "automod", (cfg) => {
				cfg.channels = (cfg.channels || []).filter((item) => item.channelId !== id);
				if (mode !== "off") cfg.channels.push({ channelId: id, mode });
				return cfg;
			});
			return message.reply(hop(mode === "off" ? "🐰 That channel can hold anything again." : `🐰 <#${id}> now keeps ${mode} only.`, { egg: true }));
		}
		if (action === "prefix") {
			const id = snowflake(args[1]);
			if (!id) return message.reply(hop("🥕 Usage: `sofilter prefix #channel on|off`."));
			const on = args[2] !== "off";
			const next = await runtime.mergeConfig(message.client, guildId, "automod", (cfg) => {
				const list = new Set(cfg.prefixFree || []);
				if (on) list.add(id);
				else list.delete(id);
				cfg.prefixFree = [...list];
				return cfg;
			});
			cache.setPrefixFree(guildId, next.prefixFree || []);
			return message.reply(hop(on ? `🐰 <#${id}> understands commands without the c. prefix.` : `🐰 <#${id}> wants the prefix again.`, { egg: true }));
		}
		return message.reply(hop("🥕 Try `sofilter show`, `emoji on`, `profanity on`, `phish on`, `invite on`, `channel`, or `prefix`."));
	},
};
