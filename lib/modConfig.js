// Shared validation and persistence for the dashboard jail/mute settings.
const CONFIG_MODELS = ["jailConfig", "imuteConfig", "rmuteConfig"];

// Look up a role and channel on whichever shard owns the guild.
async function inspectTargets(client, guildId, { roleId = null, channelId = null, logChannelId = null } = {}) {
	const read = (guild) => {
		const role = roleId ? guild.roles.cache.get(roleId) : null;
		const channel = channelId ? guild.channels.cache.get(channelId) : null;
		const logChannel = logChannelId ? guild.channels.cache.get(logChannelId) : null;
		return {
			role: role ? { managed: !!role.managed } : null,
			channel: channel ? { type: channel.type } : null,
			logChannel: logChannel ? { type: logChannel.type } : null,
		};
	};
	const guild = client?.guilds?.cache?.get(guildId);
	if (guild) return read(guild);
	if (!client?.shard) return null;
	const results = await client.shard.broadcastEval(
		(c, ctx) => {
			const g = c.guilds.cache.get(ctx.guildId);
			if (!g) return null;
			const role = ctx.roleId ? g.roles.cache.get(ctx.roleId) : null;
			const channel = ctx.channelId ? g.channels.cache.get(ctx.channelId) : null;
			const logChannel = ctx.logChannelId ? g.channels.cache.get(ctx.logChannelId) : null;
			return {
				role: role ? { managed: !!role.managed } : null,
				channel: channel ? { type: channel.type } : null,
				logChannel: logChannel ? { type: logChannel.type } : null,
			};
		},
		{ context: { guildId, roleId, channelId, logChannelId } },
	);
	return results.find((r) => r) || null;
}

function cleanId(value) {
	if (value === null || value === "") return null;
	return typeof value === "string" ? value.trim() || null : undefined;
}

/**
 * Build a validated update for one of the moderation configs.
 * Returns { data } or { error }.
 */
async function buildModConfigUpdate(client, guildId, config, { allowChannel = false } = {}) {
	const data = {};
	const fields = allowChannel ? ["roleId", "channelId", "logChannelId"] : ["roleId", "logChannelId"];
	for (const field of fields) {
		if (config[field] === undefined) continue;
		const id = cleanId(config[field]);
		if (id === undefined) return { error: `Invalid ${field}.` };
		data[field] = id;
	}

	if (data.roleId || data.channelId || data.logChannelId) {
		const found = await inspectTargets(client, guildId, data);
		if (!found) return { error: "This server is unavailable right now. Try again shortly." };
		if (data.roleId) {
			if (!found.role || data.roleId === guildId) return { error: "Choose a role from this server." };
			if (found.role.managed) return { error: "Cannot use a managed role (e.g. bot role)." };
		}
		if (data.channelId && found.channel?.type !== 2) return { error: "The jail channel must be a voice channel." };
		if (data.logChannelId && ![0, 5].includes(found.logChannel?.type)) {
			return { error: "The log channel must be a text channel." };
		}
	}

	// Runtime treats a configured role as enabled, so keep the flag in step with it.
	if (data.roleId !== undefined) data.enabled = !!data.roleId;
	return { data };
}

// The mod log channel is one shared setting stored on all three configs.
async function saveModConfig(prisma, model, guildId, data) {
	const upsert = (key, values) => prisma[key].upsert({
		where: { guildId },
		create: { guildId, ...values },
		update: values,
	});
	if (data.logChannelId === undefined) return upsert(model, data);
	const others = CONFIG_MODELS.filter((key) => key !== model);
	const [result] = await prisma.$transaction([
		upsert(model, data),
		...others.map((key) => upsert(key, { logChannelId: data.logChannelId })),
	]);
	return result;
}

module.exports = { buildModConfigUpdate, saveModConfig, CONFIG_MODELS };
