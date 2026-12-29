// Look up a guild's roles from the dashboard API, even when another shard owns the guild.

// Must stay self-contained because broadcastEval serializes this function.
function readGuildRoles(client, { guildId }) {
	const guild = client.guilds?.cache?.get(guildId);
	if (!guild) return null;
	const highest = guild.members?.me?.roles?.highest;
	return {
		botPosition: highest ? highest.position : null,
		roles: Array.from(guild.roles.cache.values(), (role) => ({
			id: role.id,
			name: role.name,
			managed: Boolean(role.managed),
			position: role.position,
		})),
	};
}

async function getGuildRoles(client, guildId) {
	if (!client) return null;
	let found = readGuildRoles(client, { guildId });
	if (!found && client.shard) {
		const results = await client.shard.broadcastEval(readGuildRoles, {
			context: { guildId },
		});
		found = results.find(Boolean) || null;
	}
	if (!found) return null;
	return {
		botPosition: found.botPosition,
		roles: new Map(found.roles.map((role) => [role.id, role])),
	};
}

module.exports = { getGuildRoles };
