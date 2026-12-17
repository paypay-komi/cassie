// Moderator roles can use Cassie's existing mod commands.
// Dashboard roles can open guild settings without Manage Server.
// Both no-op when the tables or roles are absent, so current checks stay put.

async function moderatorBypass(client, message, node) {
	if (!message?.guild || !client?.db?.prisma?.levelmodStaffRole) return false;
	let modCmd = false;
	let cursor = node;
	while (cursor) {
		if (cursor.staffCommand || cursor.name === "mod") modCmd = true;
		cursor = cursor.parentRef;
	}
	if (!modCmd) return false;
	const rows = await client.db.prisma.levelmodStaffRole
		.findMany({ where: { guildId: message.guild.id, kind: "moderator" } })
		.catch(() => []);
	const cache = message.member?.roles?.cache;
	if (!rows.length || !cache?.has) return false;
	return rows.some((row) => cache.has(row.roleId));
}

async function dashboardRoleAllows(client, guildId, userId) {
	const prisma = client?.db?.prisma;
	if (!prisma?.levelmodStaffRole?.findMany || !userId) return false;
	const rows = await prisma.levelmodStaffRole
		.findMany({ where: { guildId, kind: "dashboard" } })
		.catch(() => []);
	if (!rows.length) return false;
	const guild = client.guilds?.cache?.get(guildId);
	if (!guild?.members?.fetch) return false;
	const member = await guild.members.fetch(userId).catch(() => null);
	if (!member?.roles?.cache?.has) return false;
	return rows.some((row) => member.roles.cache.has(row.roleId));
}

module.exports = { moderatorBypass, dashboardRoleAllows };
