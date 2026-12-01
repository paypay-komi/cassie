// AI-assisted: cached lookup of which users/roles are "uwu locked" per guild.
const CACHE_TTL_MS = 2 * 60 * 1000;
const cache = new Map();
const versions = new Map();

function versionOf(guildId) {
	return versions.get(guildId) || 0;
}

async function getSets(prisma, guildId, { fresh = false } = {}) {
	if (!guildId) return { users: new Set(), roles: new Set() };
	const version = versionOf(guildId);
	if (!fresh) {
		const hit = cache.get(guildId);
		if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit;
	}

	let users;
	let roles;
	try {
		[users, roles] = await Promise.all([
			prisma.uwuLockUser.findMany({
				where: { guildId },
				select: { userId: true },
			}),
			prisma.uwuLockRole.findMany({
				where: { guildId },
				select: { roleId: true },
			}),
		]);
	} catch {
		// Transient DB failure: serve the last known state instead of caching an
		// empty set (which would silently disable locks for the whole TTL).
		const stale = cache.get(guildId);
		if (stale) return stale;
		return { at: 0, users: new Set(), roles: new Set() };
	}

	const state = {
		at: Date.now(),
		users: new Set(users.map((r) => r.userId)),
		roles: new Set(roles.map((r) => r.roleId)),
	};

	// If a lock/unlock happened while this query was in flight, the result is
	// already stale - don't cache it or the change would be lost for the TTL.
	if (version === versionOf(guildId)) cache.set(guildId, state);
	return state;
}

async function isLocked(prisma, guildId, userId, roleIds = []) {
	const state = await getSets(prisma, guildId);
	if (state.users.has(userId)) return true;
	if (!roleIds.length) return false;
	return roleIds.some((id) => state.roles.has(id));
}

function invalidateGuild(guildId) {
	if (guildId) {
		versions.set(guildId, versionOf(guildId) + 1);
		cache.delete(guildId);
		return;
	}
	for (const id of cache.keys()) versions.set(id, versionOf(id) + 1);
	cache.clear();
}

module.exports = { getSets, isLocked, invalidateGuild, CACHE_TTL_MS };
