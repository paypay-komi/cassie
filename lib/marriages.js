const db = require("../db");
const {
	DEFAULT_SCOPE,
	DEFAULT_SERVER_LIMIT,
	MAX_SERVER_LIMIT,
	normalizeConfig,
	parseLimit,
} = require("./marriageSettings");

const FIELD = "marriages";
const GUILD_FIELD = "marriageGuilds";

function objectOrEmpty(value) {
	return value && typeof value === "object" && !Array.isArray(value)
		? value
		: {};
}

function normalize(record) {
	if (!record || typeof record !== "object") return {};

	if (
		record.spouses &&
		typeof record.spouses === "object" &&
		!Array.isArray(record.spouses)
	) {
		const spouses = {};
		for (const [spouseId, info] of Object.entries(record.spouses)) {
			if (!spouseId) continue;
			spouses[spouseId] = {
				since: typeof info?.since === "string" ? info.since : null,
			};
		}
		return spouses;
	}

	if (record.spouseId) {
		return {
			[record.spouseId]: {
				since: typeof record.since === "string" ? record.since : null,
			},
		};
	}

	return {};
}

function earliestSince(left, right) {
	const leftTime = Date.parse(left);
	const rightTime = Date.parse(right);
	if (!Number.isFinite(leftTime)) return Number.isFinite(rightTime) ? right : left;
	if (!Number.isFinite(rightTime)) return left;
	return leftTime <= rightTime ? left : right;
}

function ensureUser(marriages, userId) {
	if (!marriages[userId]) marriages[userId] = { spouses: {} };
	return marriages[userId].spouses;
}

function link(marriages, userId, spouseId, since) {
	if (!userId || !spouseId || userId === spouseId) return;
	const userSpouses = ensureUser(marriages, userId);
	const spouseSpouses = ensureUser(marriages, spouseId);

	userSpouses[spouseId] = {
		since: userSpouses[spouseId]
			? earliestSince(userSpouses[spouseId].since, since)
			: since,
	};
	spouseSpouses[userId] = {
		since: spouseSpouses[userId]
			? earliestSince(spouseSpouses[userId].since, since)
			: since,
	};
}

function migrateLegacy(marriages) {
	const migrated = {};
	for (const [key, record] of Object.entries(marriages)) {
		const userId = key.includes(":") ? key.slice(key.indexOf(":") + 1) : key;
		for (const [spouseId, info] of Object.entries(normalize(record))) {
			link(migrated, userId, spouseId, info.since);
		}
	}
	return migrated;
}

function hasLegacyKeys(marriages) {
	return Object.keys(marriages).some((key) => key.includes(":"));
}

function countPairs(marriages) {
	let pairs = 0;
	for (const record of Object.values(marriages)) {
		pairs += Object.keys(normalize(record)).length;
	}
	return pairs / 2;
}

async function load() {
	const data = (await db.global.getUserDataObject()) || {};
	const raw =
		data[FIELD] && typeof data[FIELD] === "object" && !Array.isArray(data[FIELD])
			? data[FIELD]
			: {};

	if (!hasLegacyKeys(raw)) return { data, marriages: raw };

	const marriages = migrateLegacy(raw);
	if (Object.keys(marriages).length === 0) delete data[FIELD];
	else data[FIELD] = marriages;
	await db.global.updateUserDataObject(data);
	return { data, marriages };
}

async function loadGuild(guildId) {
	const data = (await db.global.getGuildSettingsObject()) || {};
	const all = objectOrEmpty(data[GUILD_FIELD]);
	const raw = objectOrEmpty(all[guildId]);
	const records = objectOrEmpty(raw.records);

	return {
		data,
		all,
		raw,
		config: normalizeConfig(raw),
		records,
	};
}

async function saveGuild(guildId, guild) {
	const next = { ...guild.raw, ...guild.config };
	if (Object.keys(guild.records).length === 0) delete next.records;
	else next.records = guild.records;

	guild.data[GUILD_FIELD] = { ...guild.all, [guildId]: next };
	await db.global.updateGuildSettingsObject(guild.data);
}

async function getStore(guildId) {
	if (guildId) {
		const guild = await loadGuild(guildId);
		if (guild.config.scope === "server") {
			return {
				scope: "server",
				guild,
				config: guild.config,
				marriages: guild.records,
			};
		}
	}

	const { data, marriages } = await load();
	return { scope: "global", data, marriages };
}

async function saveStore(guildId, store) {
	if (store.scope === "server") {
		store.guild.records = store.marriages;
		await saveGuild(guildId, store.guild);
		return;
	}

	if (Object.keys(store.marriages).length === 0) delete store.data[FIELD];
	else store.data[FIELD] = store.marriages;
	await db.global.updateUserDataObject(store.data);
}

async function migrateMarriages() {
	const data = (await db.global.getUserDataObject()) || {};
	const raw =
		data[FIELD] && typeof data[FIELD] === "object" && !Array.isArray(data[FIELD])
			? data[FIELD]
			: {};
	const migrated = migrateLegacy(raw);
	const legacy = hasLegacyKeys(raw);

	if (legacy || JSON.stringify(raw) !== JSON.stringify(migrated)) {
		if (Object.keys(migrated).length === 0) delete data[FIELD];
		else data[FIELD] = migrated;
		await db.global.updateUserDataObject(data);
	}

	return {
		migrated: legacy,
		users: Object.keys(migrated).length,
		pairs: countPairs(migrated),
	};
}

async function getSettings(guildId) {
	if (!guildId) {
		return { scope: DEFAULT_SCOPE, limit: DEFAULT_SERVER_LIMIT };
	}

	const { config } = await loadGuild(guildId);
	return config;
}

async function updateSettings(guildId, patch) {
	const guild = await loadGuild(guildId);
	guild.config = normalizeConfig({ ...guild.config, ...patch });
	await saveGuild(guildId, guild);
	return guild.config;
}

async function getMarriages(userId, guildId) {
	const store = await getStore(guildId);
	return Object.entries(normalize(store.marriages[userId])).map(
		([spouseId, info]) => ({ spouseId, since: info.since }),
	);
}

async function addMarriage(userId, spouseId, guildId) {
	if (!userId || !spouseId || userId === spouseId) {
		return { ok: false, invalid: true };
	}

	const store = await getStore(guildId);
	const userSpouses = normalize(store.marriages[userId]);
	const spouseSpouses = normalize(store.marriages[spouseId]);

	if (userSpouses[spouseId] || spouseSpouses[userId]) {
		return { ok: false, alreadyMarried: true };
	}

	if (store.scope === "server") {
		const limit = store.config.limit;
		if (Object.keys(userSpouses).length >= limit) {
			return {
				ok: false,
				limitReached: true,
				limit,
				limitedUserId: userId,
			};
		}
		if (Object.keys(spouseSpouses).length >= limit) {
			return {
				ok: false,
				limitReached: true,
				limit,
				limitedUserId: spouseId,
			};
		}
	}

	const since = new Date().toISOString();
	link(store.marriages, userId, spouseId, since);
	await saveStore(guildId, store);
	return { ok: true, since, scope: store.scope };
}

async function removeMarriage(userId, spouseId, guildId) {
	const store = await getStore(guildId);
	const userSpouses = normalize(store.marriages[userId]);
	const marriage = userSpouses[spouseId];
	if (!marriage) return null;

	const spouseSpouses = normalize(store.marriages[spouseId]);
	delete userSpouses[spouseId];
	delete spouseSpouses[userId];

	if (Object.keys(userSpouses).length === 0) delete store.marriages[userId];
	else store.marriages[userId] = { spouses: userSpouses };

	if (Object.keys(spouseSpouses).length === 0) delete store.marriages[spouseId];
	else store.marriages[spouseId] = { spouses: spouseSpouses };

	await saveStore(guildId, store);
	return { spouseId, since: marriage.since, scope: store.scope };
}

module.exports = {
	MAX_SERVER_LIMIT,
	addMarriage,
	getMarriages,
	getSettings,
	migrateMarriages,
	parseLimit,
	removeMarriage,
	updateSettings,
};
