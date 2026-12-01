const fs = require("fs");
const path = require("path");
const prisma = require("../prisma/client");
const { normalizeConfig } = require("../lib/marriageSettings");

const GLOBAL_SCOPE_ID = "global";
const USER_DATA_ID = "user_data";
const GUILD_DATA_ID = "guild_settings";
const APPLY = process.argv.includes("--apply");

function isObject(value) {
	return value && typeof value === "object" && !Array.isArray(value);
}

function canonicalPair(left, right) {
	return left < right ? [left, right] : [right, left];
}

function normalizeRecord(record) {
	if (!isObject(record)) return {};

	if (isObject(record.spouses)) {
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

function earlier(left, right) {
	if (!left) return right;
	if (!right) return left;
	return Date.parse(left) <= Date.parse(right) ? left : right;
}

function pairKey(scope, scopeId, user1Id, user2Id) {
	return `${scope}\u0000${scopeId}\u0000${user1Id}\u0000${user2Id}`;
}

function addPairs(target, links, records, scope, scopeId) {
	if (!isObject(records)) return;

	for (const [rawUserId, record] of Object.entries(records)) {
		const userId = rawUserId.includes(":")
			? rawUserId.slice(rawUserId.indexOf(":") + 1)
			: rawUserId;
		if (!userId) continue;

		for (const [spouseId, info] of Object.entries(
			normalizeRecord(record),
		)) {
			if (!spouseId || userId === spouseId) continue;
			const [user1Id, user2Id] = canonicalPair(userId, spouseId);
			const key = pairKey(scope, scopeId, user1Id, user2Id);
			const existing = target.get(key);
			target.set(key, {
				scope,
				scopeId,
				user1Id,
				user2Id,
				since: earlier(existing?.since, info.since),
			});
			links.add(`${scope}\u0000${scopeId}\u0000${userId}\u0000${spouseId}`);
		}
	}
}

function collect(userData, guildData) {
	const pairs = new Map();
	const guilds = new Map();
	const links = new Set();

	addPairs(
		pairs,
		links,
		isObject(userData.marriages) ? userData.marriages : {},
		"global",
		GLOBAL_SCOPE_ID,
	);

	if (isObject(guildData.marriageGuilds)) {
		for (const [guildId, raw] of Object.entries(
			guildData.marriageGuilds,
		)) {
			if (!guildId || !isObject(raw)) continue;
			guilds.set(guildId, normalizeConfig(raw));
			addPairs(
				pairs,
				links,
				isObject(raw.records) ? raw.records : {},
				"server",
				guildId,
			);
		}
	}

	return { pairs: [...pairs.values()], guilds, links };
}

function toRow(pair) {
	const since = pair.since ? new Date(pair.since) : null;
	return {
		scope: pair.scope,
		scopeId: pair.scopeId,
		user1Id: pair.user1Id,
		user2Id: pair.user2Id,
		since: since && !Number.isNaN(since.getTime()) ? since : null,
	};
}

function backup(userData, guildData) {
	const dir = "C:\\Users\\peyto\\AppData\\Local\\Temp\\opencode";
	fs.mkdirSync(dir, { recursive: true });
	const file = path.join(
		dir,
		`marriages-table-backfill-${Date.now()}.json`,
	);
	fs.writeFileSync(
		file,
		JSON.stringify(
			{
				marriages: userData.marriages ?? null,
				marriageGuilds: guildData.marriageGuilds ?? null,
			},
			null,
			2,
		),
		"utf8",
	);
	return file;
}

async function main() {
	const userRow = await prisma.userDataObject.findUnique({
		where: { id: USER_DATA_ID },
	});
	const guildRow = await prisma.guildSettingsObject.findUnique({
		where: { id: GUILD_DATA_ID },
	});
	const userData = userRow?.data ?? {};
	const guildData = guildRow?.data ?? {};
	const { pairs, guilds, links } = collect(userData, guildData);
	const rows = pairs.map(toRow);
	const asymmetric = [];

	for (const link of links) {
		const [scope, scopeId, userId, spouseId] = link.split("\u0000");
		const reverse = `${scope}\u0000${scopeId}\u0000${spouseId}\u0000${userId}`;
		if (!links.has(reverse)) asymmetric.push(link);
	}

	console.log(
		`Found ${rows.length} unique marriage pair(s), ${guilds.size} guild setting(s).`,
	);
	if (asymmetric.length) {
		console.warn(
			`Warning: ${asymmetric.length} one-sided marriage link(s) will become mutual.`,
		);
	}

	if (!APPLY) {
		console.log("Dry run. Re-run with --apply to create tables and remove JSON fields.");
		return;
	}

	const backupFile = backup(userData, guildData);
	console.log(`Backup written to ${backupFile}`);

	await prisma.$transaction(async (tx) => {
		if (rows.length) {
			await tx.marriage.createMany({
				data: rows,
				skipDuplicates: true,
			});
		}

		for (const [guildId, config] of guilds) {
			await tx.guildMarriageSettings.upsert({
				where: { guildId },
				update: { scope: config.scope, limit: config.limit },
				create: {
					guildId,
					scope: config.scope,
					limit: config.limit,
				},
			});
		}

		if (Object.hasOwn(userData, "marriages")) {
			const nextUserData = { ...userData };
			delete nextUserData.marriages;
			await tx.userDataObject.update({
				where: { id: USER_DATA_ID },
				data: { data: nextUserData },
			});
		}

		if (Object.hasOwn(guildData, "marriageGuilds")) {
			const nextGuildData = { ...guildData };
			delete nextGuildData.marriageGuilds;
			await tx.guildSettingsObject.update({
				where: { id: GUILD_DATA_ID },
				data: { data: nextGuildData },
			});
		}
	});

	const missing = [];
	for (const row of rows) {
		const found = await prisma.marriage.findUnique({
			where: {
				scope_scopeId_user1Id_user2Id: {
					scope: row.scope,
					scopeId: row.scopeId,
					user1Id: row.user1Id,
					user2Id: row.user2Id,
				},
			},
		});
		if (!found) missing.push(row);
	}

	if (missing.length) {
		throw new Error(`${missing.length} marriage row(s) missing after backfill`);
	}

	console.log(`Backfilled ${rows.length} marriage row(s).`);
}

main()
	.catch((err) => {
		console.error(err);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
