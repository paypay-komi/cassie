// Close expired private rooms and take back expired buff roles.
const { Events } = require("discord.js");
const store = require("../lib/econ/store");
const { sweepRooms, expireBuffRoles } = require("../lib/econ/logic");

const TIMER = Symbol.for("cassie.econ.sweep");

async function sweep(client) {
	const now = Date.now();
	const prisma = client.db.prisma;
	const guildIds = [...client.guilds.cache.keys()];
	if (!guildIds.length) return;
	// Skip the full ledger rewrite when nothing is due.
	const roomDue = await prisma.econPrivateRoom.findFirst({ where: { guildId: { in: guildIds }, closed: false, expiresAt: { lte: new Date(now) } }, select: { id: true } });
	if (!roomDue) {
		const buffed = await prisma.econGlobalUser.findMany({ where: { NOT: { buffs: { equals: [] } } }, select: { buffs: true } });
		const roleDue = buffed.some((u) => Array.isArray(u.buffs) && u.buffs.some((b) => b.roleId && b.until <= now && client.guilds.cache.has(b.guildId)));
		if (!roleDue) return;
	}
	const { rooms, roles } = await store.mutate((world) => {
		// Only handle guilds this shard owns.
		const mine = (guildId) => client.guilds.cache.has(guildId);
		const others = world.rooms.filter((r) => !mine(r.guildId));
		world.rooms = world.rooms.filter((r) => mine(r.guildId));
		const rooms = sweepRooms(world, now);
		world.rooms = [...others, ...world.rooms];
		const held = [];
		for (const user of Object.values(world.users)) {
			const foreign = (user.buffs || []).filter((b) => b.roleId && !mine(b.guildId));
			if (!foreign.length) continue;
			user.buffs = user.buffs.filter((b) => !foreign.includes(b));
			held.push([user, foreign]);
		}
		const roles = expireBuffRoles(world, now);
		for (const [user, foreign] of held) user.buffs.push(...foreign);
		return { rooms, roles };
	});
	for (const room of rooms) {
		if (!room.threadId) continue;
		const ch = await client.channels.fetch(room.threadId).catch(() => null);
		if (ch?.setArchived) await ch.setArchived(true, "Private room rental ended").catch(() => {});
	}
	for (const { userId, guildId, roleId } of roles) {
		const member = await client.guilds.cache.get(guildId)?.members.fetch(userId).catch(() => null);
		if (member) await member.roles.remove(roleId, "Buff expired").catch(() => {});
	}
}

module.exports = {
	name: Events.ClientReady,
	once: true,
	sweep,
	async execute(client) {
		if (globalThis[TIMER]) clearInterval(globalThis[TIMER]);
		const timer = setInterval(() => sweep(client).catch(() => {}), 60 * 1000);
		timer.unref?.();
		globalThis[TIMER] = timer;
	},
};
