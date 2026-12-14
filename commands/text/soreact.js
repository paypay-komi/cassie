const runtime = require("../../lib/serverops/runtime");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c8",
	name: "soreact",
	aliases: ["pawreact"],
	description: "React with an emoji when a trigger word hops by.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "list") {
			const rows = await prisma.serveropsAutoReact.findMany({ where: { guildId: message.guildId }, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No auto-reactions yet."));
			return message.reply(hop(rows.map((row) => `\`${row.id.slice(-6)}\` ${row.emoji} **${row.trigger}**`).join("\n"), { egg: true }));
		}
		if (action === "add") {
			const emoji = args[1];
			const trigger = args.slice(2).join(" ").trim().toLowerCase().slice(0, 60);
			if (!emoji || !trigger) return message.reply(hop("🥕 Usage: `soreact add 🥕 carrot`."));
			const row = await prisma.serveropsAutoReact.create({ data: { guildId: message.guildId, emoji, trigger } });
			return message.reply(hop(`🐰 I'll react ${emoji} when someone says **${trigger}**. Id \`${row.id.slice(-6)}\`.`, { egg: true }));
		}
		const rows = await prisma.serveropsAutoReact.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === args[1] || item.id.endsWith(args[1] || ""));
		if (!row) return message.reply(hop("🥕 Name a short id from `soreact list`."));
		if (action === "remove") {
			await prisma.serveropsAutoReact.delete({ where: { id: row.id } });
			return message.reply(hop("🐰 Reaction removed.", { egg: true }));
		}
		if (action === "channel" || action === "role") {
			const id = snowflake(args[2]);
			if (!id) return message.reply(hop("🥕 Mention a channel or role."));
			const key = action === "channel" ? "channelIds" : "roleIds";
			const list = [...new Set([...(row[key] || []), id])];
			await prisma.serveropsAutoReact.update({ where: { id: row.id }, data: { [key]: list } });
			return message.reply(hop("🐰 Limit saved. Empty lists mean the whole burrow.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `add`, `channel`, `role`, `remove`, or `list`."));
	},
};
