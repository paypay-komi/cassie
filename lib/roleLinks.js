// Linked role groups. If a member has any source role, the target role is
// granted; when no source role remains, the target is removed again.
const prisma = require("../prisma/client");
const { getLogger } = require("./logger");

const log = getLogger("RoleLinks");
const CACHE_MS = 5000;
const MAX_PASSES = 5;
const cache = new Map();
const syncing = new Set();

function snowflake(value) {
	return /^\d{17,20}$/.test(String(value || ""));
}

function cleanRoleIds(value) {
	if (!Array.isArray(value)) return [];
	return [...new Set(value.map(String).filter(snowflake))];
}

function normalizeInput(input = {}, existing = {}) {
	const guildId = String(input.guildId || existing.guildId || "");
	if (!snowflake(guildId)) throw new Error("invalid guild");

	const targetRoleId = String(
		input.targetRoleId || existing.targetRoleId || "",
	);
	if (!snowflake(targetRoleId)) throw new Error("invalid target role");
	if (targetRoleId === guildId) throw new Error("the target role cannot be @everyone");

	const sourceRoleIds = cleanRoleIds(
		input.sourceRoleIds !== undefined
			? input.sourceRoleIds
			: existing.sourceRoleIds,
	).filter((id) => id !== targetRoleId);
	if (!sourceRoleIds.length) throw new Error("at least one source role is required");
	if (sourceRoleIds.includes(guildId)) {
		throw new Error("@everyone cannot be a source role");
	}

	const name = String(input.name || existing.name || "Role link")
		.trim()
		.slice(0, 80);
	if (!name) throw new Error("invalid name");

	return {
		guildId,
		name,
		targetRoleId,
		sourceRoleIds,
		enabled:
			input.enabled === undefined
				? existing.enabled ?? true
				: Boolean(input.enabled),
	};
}

function invalidate(guildId) {
	if (guildId) cache.delete(guildId);
	else cache.clear();
}

async function listRoleLinks(guildId, { force = false } = {}) {
	if (!guildId) return [];
	const cached = cache.get(guildId);
	if (!force && cached && Date.now() - cached.at < CACHE_MS) {
		return cached.data;
	}
	const rows = await prisma.guildRoleLink.findMany({
		where: { guildId },
		orderBy: { name: "asc" },
	});
	cache.set(guildId, { at: Date.now(), data: rows });
	return rows;
}

async function getRoleLink(id) {
	if (!id) return null;
	return prisma.guildRoleLink.findUnique({ where: { id } });
}

async function createRoleLink(input) {
	const data = normalizeInput(input);
	const created = await prisma.guildRoleLink.create({ data });
	invalidate(data.guildId);
	return created;
}

async function updateRoleLink(id, patch = {}) {
	const existing = await prisma.guildRoleLink.findUnique({ where: { id } });
	if (!existing) throw new Error("role link not found");
	const data = normalizeInput({ ...patch, guildId: existing.guildId }, existing);
	const updated = await prisma.guildRoleLink.update({
		where: { id },
		data,
	});
	invalidate(existing.guildId);
	return updated;
}

async function deleteRoleLink(id) {
	const existing = await prisma.guildRoleLink.findUnique({ where: { id } });
	if (!existing) return null;
	await prisma.guildRoleLink.delete({ where: { id } });
	invalidate(existing.guildId);
	return existing;
}

function hasAnyRole(member, roleIds) {
	return roleIds.some((id) => member.roles.cache.has(id));
}

async function canManageRole(guild, roleId) {
	const me = guild.members?.me;
	if (!me) return false;
	const role =
		guild.roles.cache.get(roleId) ||
		(await guild.roles.fetch(roleId).catch(() => null));
	if (!role || role.managed || role.id === guild.id) return false;
	return me.roles.highest.comparePositionTo(role) > 0;
}

async function syncMemberRoleLinks(guild, member, options = {}) {
	const empty = { added: 0, removed: 0 };
	if (!guild || !member || member.user?.bot) return empty;
	if (options.links) return runSync(guild, member, options.links);
	return runSync(guild, member, await listRoleLinks(guild.id));
}

async function runSync(guild, member, allLinks) {
	const key = `${guild.id}:${member.id}`;
	if (syncing.has(key)) return { added: 0, removed: 0 };
	syncing.add(key);

	try {
		const links = (allLinks || []).filter(
			(link) =>
				link.enabled &&
				link.targetRoleId &&
				Array.isArray(link.sourceRoleIds) &&
				link.sourceRoleIds.length,
		);
		if (!links.length) return { added: 0, removed: 0 };

		let added = 0;
		let removed = 0;

		for (let pass = 0; pass < MAX_PASSES; pass++) {
			let changed = false;

			for (const link of links) {
				const shouldHave = hasAnyRole(member, link.sourceRoleIds);
				const hasTarget = member.roles.cache.has(link.targetRoleId);
				if (shouldHave === hasTarget) continue;
				if (!(await canManageRole(guild, link.targetRoleId))) {
					log.warn(
						`Cannot manage role ${link.targetRoleId} in ${guild.id}; check role hierarchy.`,
					);
					continue;
				}

				try {
					if (shouldHave) {
						await member.roles.add(
							link.targetRoleId,
							`Role link: ${link.name}`,
						);
						added++;
					} else {
						await member.roles.remove(
							link.targetRoleId,
							`Role link: ${link.name}`,
						);
						removed++;
					}
					changed = true;
				} catch (err) {
					log.warn(
						`Could not sync role ${link.targetRoleId} for ${member.id}: ${err.message}`,
					);
				}
			}

			if (!changed) break;
		}

		return { added, removed };
	} finally {
		syncing.delete(key);
	}
}

async function syncGuildRoleLinks(client, guildId) {
	const guild =
		client?.guilds?.cache?.get(guildId) ||
		(await client?.guilds?.fetch?.(guildId).catch(() => null));
	if (!guild) return { ok: false, error: "guild not found" };

	invalidate(guildId);
	const links = await listRoleLinks(guildId, { force: true });
	if (!links.length) return { ok: true, scanned: 0, added: 0, removed: 0 };

	const members = await guild.members.fetch().catch(() => null);
	if (!members) return { ok: false, error: "could not fetch members" };

	let added = 0;
	let removed = 0;
	for (const member of members.values()) {
		const result = await syncMemberRoleLinks(guild, member, { links });
		added += result.added;
		removed += result.removed;
	}

	return { ok: true, scanned: members.size, added, removed };
}

module.exports = {
	listRoleLinks,
	getRoleLink,
	createRoleLink,
	updateRoleLink,
	deleteRoleLink,
	syncMemberRoleLinks,
	syncGuildRoleLinks,
	invalidateGuildRoleLinks: invalidate,
};