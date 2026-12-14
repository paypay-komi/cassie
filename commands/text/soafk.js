const runtime = require("../../lib/serverops/runtime");
const community = require("../../lib/serverops/community");
const cache = require("../../lib/serverops/cache");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11cb",
	name: "soafk",
	aliases: ["pawafk"],
	description: "List AFK bunnies, clear one, and ignore channels.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		const row = await runtime.loadConfig(message.client, message.guildId);
		const ignored = runtime.bag(row, "community").afkIgnore || [];
		if (action === "ignore" || action === "unignore") {
			const id = snowflake(args[1]);
			if (!id) return message.reply(hop("🥕 Mention a channel to ignore."));
			const next = await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => {
				const set = new Set(cfg.afkIgnore || []);
				if (action === "ignore") set.add(id);
				else set.delete(id);
				cfg.afkIgnore = [...set];
				return cfg;
			});
			cache.setAfkIgnore(message.guildId, next.afkIgnore || []);
			return message.reply(hop("🐰 AFK ignore list updated. Mentions in those channels stay quiet.", { egg: true }));
		}
		if (action === "listignore") {
			return message.reply(hop(ignored.length ? ignored.map((id) => `<#${id}>`).join("\n") : "🥕 No ignored channels.", { egg: true }));
		}
		if (action === "remove") {
			const userId = snowflake(args[1]);
			if (!userId) return message.reply(hop("🥕 Mention the member to clear."));
			await prisma.globalAfkUser.delete({ where: { userId } }).catch(() => null);
			message.client.afk?.delete?.(userId);
			return message.reply(hop("🐰 Cleared that AFK, if they had one.", { egg: true }));
		}
		const memberIds = message.guild.members?.cache ? [...message.guild.members.cache.keys()] : [];
		const rows = await prisma.globalAfkUser.findMany({ take: 50 }).catch(() => []);
		const shown = community.filterAfk(rows, { memberIds, ignoredChannels: ignored });
		if (!shown.length) return message.reply(hop("🐰 Nobody cached here is AFK."));
		return message.reply(hop(shown.slice(0, 15).map((item) => `<@${item.userId}> — ${item.reason || "no reason"}`).join("\n"), { egg: true }));
	},
};
