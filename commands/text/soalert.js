const runtime = require("../../lib/serverops/runtime");
const alerts = require("../../lib/serverops/alerts");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

function db(message) {
	return message.client.db.prisma;
}

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "soalert",
	aliases: ["pawalert"],
	description: "Burrow alerts for videos, lives, posts, and daily pictures Cassie can fetch without a new key.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "list").toLowerCase();
		const prisma = db(message);
		if (action === "kinds") {
			const skipped = Object.entries(alerts.SKIPPED).map(([kind, reason]) => `• ${kind}: ${reason}`);
			return message.reply(hop(`🐰 **Awake:** ${alerts.SUPPORTED.join(", ")}\n\n🥕 **Still outside the burrow:**\n${skipped.join("\n")}`, { egg: true }));
		}
		if (action === "list") {
			const rows = await prisma.serveropsAlert.findMany({ where: { guildId: message.guildId }, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No alerts yet. `soalert kinds` shows what can hop in."));
			const lines = rows.map((row) => `\`${row.id.slice(-6)}\` **${row.kind}** ${row.target} → <#${row.channelId}>${row.enabled ? "" : " · off"}`);
			return message.reply(hop(lines.join("\n"), { egg: true }));
		}
		if (action === "add") {
			const kind = (args[1] || "").toLowerCase();
			const target = args[2];
			const channelId = snowflake(args[3]) || message.channelId;
			if (alerts.SKIPPED[kind]) return message.reply(hop(`🥕 ${alerts.SKIPPED[kind]}`));
			if (!alerts.SUPPORTED.includes(kind) || !target) {
				return message.reply(hop("🥕 Usage: `soalert add youtube|kick|bluesky|reddit|anime|animenews|recommend|critter <target> #channel`."));
			}
			const row = await prisma.serveropsAlert.upsert({
				where: { guildId_kind_target: { guildId: message.guildId, kind, target: target.slice(0, 120) } },
				create: { guildId: message.guildId, kind, target: target.slice(0, 120), channelId },
				update: { channelId, enabled: true },
			});
			return message.reply(hop(`🐰 Alert \`${row.id.slice(-6)}\` is watching **${kind}** ${target}.`, { egg: true }));
		}
		const idTail = args[1];
		const rows = await prisma.serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("🥕 Name an alert id from `soalert list`, or `add` a new one."));
		if (action === "remove") {
			await prisma.serveropsAlert.delete({ where: { id: row.id } });
			return message.reply(hop("🐰 Alert filled back in.", { egg: true }));
		}
		if (action === "ping") {
			const roleId = snowflake(args[2]);
			await prisma.serveropsAlert.update({ where: { id: row.id }, data: { pingRoleId: roleId } });
			return message.reply(hop(roleId ? "🐰 I'll ping that role when something new appears." : "🥕 Name a role to ping.", { egg: true }));
		}
		if (action === "name") {
			await prisma.serveropsAlert.update({ where: { id: row.id }, data: { displayName: args.slice(2).join(" ").slice(0, 80) || null } });
			return message.reply(hop("🐰 Display name saved.", { egg: true }));
		}
		if (action === "avatar") {
			const url = /^https?:\/\//i.test(args[2] || "") ? args[2] : null;
			if (!url) return message.reply(hop("🥕 Give an https avatar link."));
			await prisma.serveropsAlert.update({ where: { id: row.id }, data: { avatarUrl: url } });
			return message.reply(hop("🐰 Custom avatar saved.", { egg: true }));
		}
		if (action === "viewers") {
			await prisma.serveropsAlert.update({ where: { id: row.id }, data: { showViewers: args[2] !== "off" } });
			return message.reply(hop("🐰 Viewer count toggle saved.", { egg: true }));
		}
		if (action === "every") {
			const mins = Math.max(5, Math.min(24 * 60, Number(args[2]) || 30));
			await prisma.serveropsAlert.update({ where: { id: row.id }, data: { everyMin: mins } });
			return message.reply(hop(`🐰 I'll check every ${mins} minutes.`, { egg: true }));
		}
		return message.reply(hop("🥕 Try `soalert list`, `kinds`, `add`, `ping`, `name`, `avatar`, `viewers`, `every`, or `remove`."));
	},
};
