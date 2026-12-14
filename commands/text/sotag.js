const runtime = require("../../lib/serverops/runtime");
const automation = require("../../lib/serverops/automation");
const { category, hop, snowflake, deny } = require("../../lib/serverops/kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11d3",
	name: "sotag",
	aliases: ["pawtag"],
	description: "Role tags that add, remove, or toggle a role, with an optional gate role.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "use") {
			const name = cleanName(args[1]);
			const tag = await prisma.serveropsTagRole.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } });
			if (!tag) return message.reply(hop("🥕 That tag isn't planted."));
			const roles = message.member?.roles?.cache ? [...message.member.roles.cache.keys()] : [];
			const plan = automation.tagAction(tag, roles.includes(tag.roleId), roles);
			if (!plan.ok) return message.reply(hop(`🥕 ${plan.reason}.`));
			if (plan.op === "add") await message.member.roles.add(tag.roleId).catch(() => {});
			if (plan.op === "remove") await message.member.roles.remove(tag.roleId).catch(() => {});
			return message.reply(hop(plan.op === "keep" ? "🐰 You already matched that tag." : `🐰 Role ${plan.op === "add" ? "added" : "removed"}.`, { egg: true }));
		}
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked && action !== "list") return blocked;
		if (action === "list") {
			const rows = await prisma.serveropsTagRole.findMany({ where: { guildId: message.guildId }, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No role tags. Plain `tag` still stores text."));
			return message.reply(hop(rows.map((row) => `**${row.name}** ${row.mode} <@&${row.roleId}>`).join("\n"), { egg: true }));
		}
		const name = cleanName(args[1]);
		if (!name) return message.reply(hop("🥕 Name the tag."));
		if (action === "add") {
			const roleId = snowflake(args[2]);
			const mode = ["add", "remove", "toggle"].includes(args[3]) ? args[3] : "toggle";
			if (!roleId) return message.reply(hop("🥕 Usage: `sotag add name @role toggle`."));
			await prisma.serveropsTagRole.upsert({
				where: { guildId_name: { guildId: message.guildId, name } },
				create: { guildId: message.guildId, name, roleId, mode },
				update: { roleId, mode },
			});
			return message.reply(hop(`🐰 **${name}** will ${mode} that role. \`sotag use ${name}\`.`, { egg: true }));
		}
		const tag = await prisma.serveropsTagRole.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } });
		if (!tag) return message.reply(hop("🥕 That tag isn't in this burrow."));
		if (action === "remove") {
			await prisma.serveropsTagRole.delete({ where: { id: tag.id } });
			return message.reply(hop("🐰 Tag removed.", { egg: true }));
		}
		if (action === "gate") {
			const gateRoleId = snowflake(args[2]);
			await prisma.serveropsTagRole.update({ where: { id: tag.id }, data: { gateRoleId } });
			return message.reply(hop(gateRoleId ? "🐰 Only bunnies with that role can use the tag." : "🥕 Mention a gate role.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `add`, `use`, `gate`, `remove`, or `list`."));
	},
};
