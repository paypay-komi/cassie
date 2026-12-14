const runtime = require("../../lib/serverops/runtime");
const counters = require("../../lib/serverops/counters");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c5",
	name: "socount",
	aliases: ["pawcount"],
	description: "Voice-channel stat counters, goals, and {count} name tags.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "list") {
			const rows = await prisma.serveropsCounter.findMany({ where: { guildId: message.guildId } });
			if (!rows.length) return message.reply(hop(`🥕 No counters yet. Kinds: ${counters.ALL_KINDS.join(", ")}.`));
			return message.reply(hop(rows.map((row) => `<#${row.channelId}> **${row.kind}** \`${row.template}\``).join("\n"), { egg: true }));
		}
		const channelId = snowflake(args[1]);
		if (!channelId) return message.reply(hop("🥕 Usage: `socount add #channel members` or `goal` / `text` / `remove`."));
		if (action === "remove") {
			await prisma.serveropsCounter.deleteMany({ where: { guildId: message.guildId, channelId } });
			return message.reply(hop("🐰 Counter removed.", { egg: true }));
		}
		if (action === "add") {
			const kind = (args[2] || "").toLowerCase();
			if (!counters.ALL_KINDS.includes(kind) || kind === "goal" || kind === "static") {
				return message.reply(hop(`🥕 Pick a stat kind: ${[...counters.BASIC_KINDS, ...counters.ADVANCED_KINDS].join(", ")}.`));
			}
			const roleId = snowflake(args[3]);
			if ((kind === "with_role" || kind === "without_role") && !roleId) {
				return message.reply(hop("🥕 That kind needs a role: `socount add #channel with_role @role`."));
			}
			await prisma.serveropsCounter.upsert({
				where: { guildId_channelId: { guildId: message.guildId, channelId } },
				create: { guildId: message.guildId, channelId, kind, roleId, template: `{count} ${kind.replaceAll("_", " ")}` },
				update: { kind, roleId, enabled: true },
			});
			return message.reply(hop("🐰 Counter planted. Online counts only see presences Discord already shares.", { egg: true }));
		}
		if (action === "goal") {
			const milestones = String(args[2] || "").split(",").map((n) => Number(n.trim())).filter((n) => n > 0);
			if (!milestones.length) return message.reply(hop("🥕 Usage: `socount goal #channel 100,250,500`."));
			await prisma.serveropsCounter.upsert({
				where: { guildId_channelId: { guildId: message.guildId, channelId } },
				create: { guildId: message.guildId, channelId, kind: "goal", milestones, template: "{count}/{goal} members" },
				update: { kind: "goal", milestones, template: "{count}/{goal} members", enabled: true },
			});
			return message.reply(hop("🐰 Goal counter will hop to the next milestone.", { egg: true }));
		}
		if (action === "text") {
			const template = args.slice(2).join(" ").slice(0, 100);
			if (!template.includes("{count}") && !template.includes("{goal}")) {
				return message.reply(hop("🥕 Include `{count}` or `{goal}` so the name can change."));
			}
			await prisma.serveropsCounter.upsert({
				where: { guildId_channelId: { guildId: message.guildId, channelId } },
				create: { guildId: message.guildId, channelId, kind: "static", template, count: 0 },
				update: { template },
			});
			return message.reply(hop("🐰 Static name saved. `socount set #channel 3` changes {count}.", { egg: true }));
		}
		if (action === "set") {
			const count = Number(args[2]);
			if (!Number.isFinite(count)) return message.reply(hop("🥕 Usage: `socount set #channel 3`."));
			await prisma.serveropsCounter.updateMany({ where: { guildId: message.guildId, channelId }, data: { count: Math.max(0, Math.floor(count)) } });
			return message.reply(hop("🐰 Count updated.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `socount list`, `add`, `goal`, `text`, `set`, or `remove`."));
	},
};
