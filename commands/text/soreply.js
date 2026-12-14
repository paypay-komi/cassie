const runtime = require("../../lib/serverops/runtime");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11ca",
	name: "soreply",
	aliases: ["pawreply"],
	description: "Auto replies with {*} wildcards, channel and role limits, embeds, and link buttons.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "list") {
			const rows = await prisma.serveropsReply.findMany({ where: { guildId: message.guildId }, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No burrow replies yet. Plain `autoreply` is separate."));
			return message.reply(hop(rows.map((row) => `\`${row.id.slice(-6)}\` **${row.trigger}**`).join("\n"), { egg: true }));
		}
		if (action === "add") {
			const text = args.slice(1).join(" ");
			const [trigger, response] = text.split("|").map((part) => (part || "").trim());
			if (!trigger || !response) return message.reply(hop("🥕 Usage: `soreply add hello {*} | Hi {1}`."));
			const row = await prisma.serveropsReply.create({
				data: { guildId: message.guildId, trigger: trigger.slice(0, 120), response: response.slice(0, 1500) },
			});
			return message.reply(hop(`🐰 Reply \`${row.id.slice(-6)}\` planted.`, { egg: true }));
		}
		const rows = await prisma.serveropsReply.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === args[1] || item.id.endsWith(args[1] || ""));
		if (!row) return message.reply(hop("🥕 Name a short id from `soreply list`."));
		if (action === "remove") {
			await prisma.serveropsReply.delete({ where: { id: row.id } });
			return message.reply(hop("🐰 Reply removed.", { egg: true }));
		}
		if (action === "channel" || action === "role" || action === "denyrole") {
			const id = snowflake(args[2]);
			if (!id) return message.reply(hop("🥕 Mention a channel or role."));
			const key = action === "channel" ? "channelIds" : action === "role" ? "roleIds" : "denyRoleIds";
			await prisma.serveropsReply.update({ where: { id: row.id }, data: { [key]: [...new Set([...(row[key] || []), id])] } });
			return message.reply(hop("🐰 Limit saved.", { egg: true }));
		}
		if (action === "embed") {
			const text = args.slice(2).join(" ");
			const [title, description] = text.split("|").map((part) => (part || "").trim());
			if (!title) return message.reply(hop("🥕 Usage: `soreply embed <id> Title | words`."));
			await prisma.serveropsReply.update({ where: { id: row.id }, data: { embedJson: { title: title.slice(0, 200), description: (description || row.response).slice(0, 1500) } } });
			return message.reply(hop("🐰 Embed saved.", { egg: true }));
		}
		if (action === "button") {
			const label = args[2];
			const url = args[3];
			if (!label || !/^https?:\/\//i.test(url || "")) return message.reply(hop("🥕 Usage: `soreply button <id> Label https://example.com`."));
			const buttons = [...(Array.isArray(row.buttons) ? row.buttons : []), { label: label.slice(0, 80), url }].slice(-5);
			await prisma.serveropsReply.update({ where: { id: row.id }, data: { buttons } });
			return message.reply(hop("🐰 Link button saved.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `add`, `embed`, `button`, `channel`, `role`, `denyrole`, `remove`, or `list`."));
	},
};
