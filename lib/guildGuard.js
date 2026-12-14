const { getUserGuilds } = require("./guildListCache");

function readConfig() {
	try {
		return require("../config.json");
	} catch (err) {
		if (err && err.code === "MODULE_NOT_FOUND") return {};
		throw err;
	}
}

const config = readConfig();

const MANAGE_GUILD = 0x20;

function botOwnerIds(client) {
	const fromClient = Array.isArray(client?.owners) ? client.owners : [];
	if (fromClient.length) return fromClient;
	return Array.isArray(config.owners) ? config.owners : [];
}

function isBotOwner(session, client) {
	const userId = session?.user?.id;
	return Boolean(userId && botOwnerIds(client).includes(userId));
}

async function botGuildInfo(client, guildId) {
	if (!client) return null;
	let guild = client.guilds?.cache?.get(guildId);
	if (!guild && client.shard) {
		const results = await client.shard.broadcastEval(
			(c, { id }) => {
				const g = c.guilds.cache.get(id);
				return g ? { id: g.id, name: g.name, icon: g.icon } : null;
			},
			{ context: { id: guildId } },
		);
		guild = results.find(Boolean) || null;
	}
	if (!guild) return null;
	return {
		id: guild.id,
		name: guild.name,
		icon: guild.icon
			? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`
			: null,
	};
}

// In-memory permission cache keyed by `${userId}:${guildId}`
const permsCache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE = 1000;

function cached(userId, guildId) {
	const key = `${userId}:${guildId}`;
	const entry = permsCache.get(key);
	if (entry && Date.now() - entry.time < CACHE_TTL) {
		return entry.guild;
	}
	return null;
}

function setCached(userId, guildId, guild) {
	const key = `${userId}:${guildId}`;
	permsCache.set(key, { guild, time: Date.now() });
	// Evict oldest when over limit
	if (permsCache.size > MAX_CACHE) {
		const oldest = permsCache.keys().next().value;
		permsCache.delete(oldest);
	}
}

/**
 * Verifies that (a) the guild exists, (b) the user has Manage Server
 * permission (or is owner), and (c) the bot is in the guild.
 *
 * Calls the Discord API with the user's OAuth access token — same approach
 * as the guilds list endpoint.
 *
 * @param {object} session - Express session (must have .user and .accessToken)
 * @param {string} guildId - Target Discord guild ID
 * @param {object} [client] - Discord.js client (optional, enables bot-membership check)
 * @returns {{ ok: true, guild: { id, name, icon } } | { ok: false, error: string, status: number }}
 */
async function requireGuildAccess(session, guildId, client) {
	if (
		!session?.user?.id ||
		(!session?.accessToken && !session?.refreshToken)
	) {
		return { ok: false, error: "Unauthorized", status: 401 };
	}

	// Bot owners can manage every guild the bot is in.
	if (isBotOwner(session, client)) {
		const info = await botGuildInfo(client, guildId);
		if (!info) {
			return { ok: false, error: "Bot is not in this guild", status: 404 };
		}
		setCached(session.user.id, guildId, info);
		return { ok: true, guild: info, owner: true };
	}

	// Check in-memory cache
	const hit = cached(session.user.id, guildId);
	if (hit) return { ok: true, guild: hit };

	// Fetch user's guilds (shared short-lived cache with the dashboard)
	let discordGuilds;
	try {
		discordGuilds = await getUserGuilds(session);
	} catch (err) {
		if (err.status === 401) {
			return { ok: false, error: "Session expired, please re-login", status: 401 };
		}
		return { ok: false, error: "Failed to fetch guilds from Discord", status: 502 };
	}

	// Find the guild
	const guild = discordGuilds.find((g) => g.id === guildId);
	if (!guild) {
		return { ok: false, error: "Guild not found", status: 404 };
	}

	// Check Manage Server permission
	const isManageable =
		guild.owner || (Number(guild.permissions) & MANAGE_GUILD) === MANAGE_GUILD;
	if (!isManageable) {
		// Dashboard manager roles may edit settings without Manage Server.
		// No configured roles means the original 403.
		const { dashboardRoleAllows } = require("./levelmod/staffGate");
		const allowed = await dashboardRoleAllows(client, guildId, session.user.id).catch(() => false);
		if (!allowed) {
			return { ok: false, error: "Forbidden — you need Manage Server permission", status: 403 };
		}
	}

	// Verify bot is in the guild (cross-shard)
	if (client) {
		let botIn = !!client.guilds.cache.get(guildId);
		if (!botIn && client.shard) {
			const results = await client.shard.broadcastEval(
				(c, { id }) => c.guilds.cache.has(id),
				{ context: { id: guildId } },
			);
			botIn = results.some(Boolean);
		}
		if (!botIn) {
			return { ok: false, error: "Bot is not in this guild", status: 404 };
		}
	}

	const guildInfo = {
		id: guild.id,
		name: guild.name,
		icon: guild.icon
			? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`
			: null,
	};

	setCached(session.user.id, guildId, guildInfo);
	return { ok: true, guild: guildInfo };
}

module.exports = { requireGuildAccess, isBotOwner };
