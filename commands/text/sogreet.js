const runtime = require("../../lib/serverops/runtime");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

function paint(label, cfg) {
	return [
		`🐰 **${label}**`,
		cfg.channelId ? `Channel: <#${cfg.channelId}>` : "No channel yet.",
		`Enabled: ${cfg.enabled === false ? "no" : "yes"}`,
		`Ignore bots: ${cfg.ignoreBots === false ? "no" : "yes"}`,
		`Card: ${cfg.card?.enabled ? "on" : "off"}`,
		`Buttons: ${(cfg.buttons || []).length} · reactions: ${(cfg.reactions || []).join(" ") || "none"}`,
		`Role pings: ${(cfg.pingRoleIds || []).length}`,
	].join("\n");
}

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c3",
	name: "sogreet",
	aliases: ["pawgreet"],
	description: "Embed welcomes and goodbyes, with a card, buttons, reactions, and role pings.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const which = args[0] === "goodbye" ? "goodbye" : "welcome";
		const action = (which === "goodbye" ? args[1] : args[0] || "show").toLowerCase();
		const rest = which === "goodbye" ? args.slice(2) : args.slice(1);
		if (action === "show" || !args[0]) {
			const row = await runtime.loadConfig(message.client, message.guildId);
			return message.reply(hop(`${paint("Welcome", runtime.bag(row, "welcome"))}\n\n${paint("Goodbye", runtime.bag(row, "goodbye"))}`, { egg: true }));
		}
		const key = which;
		if (action === "channel") {
			const id = snowflake(rest[0]) || message.channelId;
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => ({ ...cfg, channelId: id, enabled: true }));
			return message.reply(hop(`🐰 ${key} messages will land in <#${id}>.`, { egg: true }));
		}
		if (action === "on" || action === "off") {
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => ({ ...cfg, enabled: action === "on" }));
			return message.reply(hop(`🐰 ${key} is ${action === "on" ? "hopping" : "quiet"}.`, { egg: true }));
		}
		if (action === "bots") {
			const ignore = rest[0] !== "off";
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => ({ ...cfg, ignoreBots: ignore }));
			return message.reply(hop(ignore ? "🐰 Bots are left out of the greeting." : "🐰 Bots get a greeting too.", { egg: true }));
		}
		if (action === "embed") {
			const field = (rest[0] || "desc").toLowerCase();
			const text = rest.slice(1).join(" ").slice(0, 500);
			if (!text && field !== "clear") return message.reply(hop("🥕 Usage: `sogreet embed title|desc|author|footer|image|color|field Hello`."));
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => {
				cfg.embed = { ...(cfg.embed || {}) };
				if (field === "title" || field === "desc" || field === "author" || field === "footer" || field === "image") {
					cfg.embed[field === "desc" ? "description" : field] = text;
				} else if (field === "color") {
					const hex = text.replace("#", "");
					cfg.embed.color = /^[0-9a-fA-F]{6}$/.test(hex) ? Number.parseInt(hex, 16) : cfg.embed.color;
				} else if (field === "field") {
					const [name, value] = text.split("|");
					cfg.embed.fields = [...(cfg.embed.fields || []), { name: (name || "Note").trim(), value: (value || "—").trim() }].slice(-5);
				}
				return cfg;
			});
			return message.reply(hop("🐰 Greeting embed updated.", { egg: true }));
		}
		if (action === "card") {
			const on = rest[0] !== "off";
			const text = rest.slice(on && rest[0] === "on" ? 1 : 0).join(" ") || "Welcome to the burrow";
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => ({ ...cfg, card: { enabled: on, text: text.slice(0, 72) } }));
			return message.reply(hop(on ? "🐰 The welcome card will draw a little bunny." : "🐰 Card tucked away.", { egg: true }));
		}
		if (action === "attach") {
			const url = rest[0] && /^https?:\/\//i.test(rest[0]) ? rest[0] : "";
			if (!url) return message.reply(hop("🥕 Give an https link to a gif or image."));
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => ({ ...cfg, attachmentUrl: url }));
			return message.reply(hop("🐰 That picture will ride along with the greeting.", { egg: true }));
		}
		if (action === "button") {
			const label = rest[0];
			const url = rest[1];
			if (!label || !/^https?:\/\//i.test(url || "")) return message.reply(hop("🥕 Usage: `sogreet button Rules https://example.com`."));
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => {
				cfg.buttons = [...(cfg.buttons || []), { label: label.slice(0, 80), url }].slice(-5);
				return cfg;
			});
			return message.reply(hop("🐰 Button added. It only opens the link.", { egg: true }));
		}
		if (action === "react") {
			const emoji = rest[0];
			if (!emoji) return message.reply(hop("🥕 Name an emoji to put on the greeting."));
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => {
				cfg.reactions = [...new Set([...(cfg.reactions || []), emoji])].slice(-5);
				return cfg;
			});
			return message.reply(hop("🐰 I'll react on the greeting.", { egg: true }));
		}
		if (action === "ping") {
			const id = snowflake(rest[0]);
			const seconds = Number(rest[1]);
			if (!id) return message.reply(hop("🥕 Usage: `sogreet ping @role 60`."));
			await runtime.mergeConfig(message.client, message.guildId, key, (cfg) => {
				cfg.pingRoleIds = [...new Set([...(cfg.pingRoleIds || []), id])].slice(-3);
				if (Number.isFinite(seconds)) cfg.pingCooldownSec = Math.max(10, Math.min(3600, seconds));
				return cfg;
			});
			return message.reply(hop("🐰 Role ping saved. It waits out the cooldown so it doesn't thump too often.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `sogreet channel`, `embed`, `card`, `attach`, `button`, `react`, `ping`, `bots`, or `goodbye ...`."));
	},
};
