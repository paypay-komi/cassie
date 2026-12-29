// AI-assisted: route-level regression coverage for automod validation without
// touching the live database or requiring a running dashboard session.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(
	path.dirname(require.resolve("./automod.test.js")),
	"..",
);
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));

function loadRoute(relativePath, prisma) {
	const routePath = require.resolve(path.join(ROOT, relativePath));
	const oldDb = require.cache[DB_PATH];
	const oldGuard = require.cache[GUARD_PATH];
	const oldRoute = require.cache[routePath];

	require.cache[DB_PATH] = {
		id: DB_PATH,
		filename: DB_PATH,
		loaded: true,
		exports: { prisma },
	};
	require.cache[GUARD_PATH] = {
		id: GUARD_PATH,
		filename: GUARD_PATH,
		loaded: true,
		exports: { requireGuildAccess: async () => ({ ok: true }) },
	};
	delete require.cache[routePath];

	const route = require(routePath);

	if (oldDb) require.cache[DB_PATH] = oldDb;
	else delete require.cache[DB_PATH];
	if (oldGuard) require.cache[GUARD_PATH] = oldGuard;
	else delete require.cache[GUARD_PATH];
	if (oldRoute) require.cache[routePath] = oldRoute;
	else delete require.cache[routePath];

	return route;
}

function makeReq(body) {
	return {
		session: { user: { id: "session-user" } },
		body,
		app: { locals: { client: {} } },
		query: {},
	};
}

function makeRes() {
	const res = {
		statusCode: 200,
		body: null,
		status(code) {
			res.statusCode = code;
			return res;
		},
		json(body) {
			res.body = body;
			return res;
		},
	};
	return res;
}

test("automod update rejects conflicting actions before writing", async () => {
	let writes = 0;
	const route = loadRoute("routes/api/data/guild-automod-update.js", {
		automodConfig: {
			upsert: async () => {
				writes++;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			config: { punishments: ["ban", "timeout"] },
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /Ban cannot be combined/);
	assert.equal(writes, 0);
});

test("automod update stores stacked actions and separate deletion state", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-update.js", {
		automodConfig: {
			upsert: async (args) => {
				captured = args;
				return { guildId: "guild-1", ...args.create, ...args.update };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			config: {
				punishments: ["warn", "timeout"],
				deleteMessage: false,
				maxStrikes: 5,
				strikeDecayHours: 24,
			},
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.deepEqual(captured.create.punishments, ["warn", "timeout"]);
	assert.equal(captured.create.deleteMessage, false);
	assert.equal(captured.create.punishment, "warn");
	assert.equal(captured.create.maxStrikes, 5);
	assert.equal(captured.create.strikeDecayHours, 24);
});

test("automod filter API rejects unimplemented advanced filters", async () => {
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "nsfw",
			enabled: true,
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.equal(res.body.error, "This filter is not available yet.");
});

test("automod filter API clamps spam thresholds and keeps defaults", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}), update: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "spam",
			enabled: true,
			threshold: 1,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.threshold, 2);
	assert.equal(captured.create.window, 5);
	assert.equal(captured.create.enabled, true);
});

test("automod filter API keeps a blank duration as inheritance", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "caps",
			enabled: true,
			punishments: ["timeout"],
			punishmentsOverride: true,
			punishmentDuration: null,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.punishmentDuration, null);
	assert.deepEqual(captured.create.punishments, ["timeout"]);
});

test("automod filter API refuses to enable an empty keyword filter", async () => {
	let writes = 0;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async () => {
				writes++;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "keyword",
			enabled: true,
			blacklisted: [],
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /at least one keyword/i);
	assert.equal(writes, 0);
});

test("automod filter API requires a protected role for mention restrictions", async () => {
	let writes = 0;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async () => {
				writes++;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "mentions",
			enabled: true,
			protectedRoleIds: [],
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /protected role/i);
	assert.equal(writes, 0);
});

test("automod filter API stores mention protected and allowed lists", async () => {
	let captured;
	let enabledConfig;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: {
			upsert: async () => ({}),
			update: async (args) => {
				enabledConfig = args.data;
				return args.data;
			},
		},
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "mentions",
			enabled: true,
			protectedRoleIds: ["100000000000000001"],
			allowedRoleIds: ["100000000000000002"],
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.deepEqual(enabledConfig, { enabled: true });
	assert.equal(captured.create.deleteMessage, true);
	assert.deepEqual(captured.create.protectedRoleIds, [
		"100000000000000001",
	]);
	assert.deepEqual(captured.create.allowedRoleIds, ["100000000000000002"]);
});

test("automod filter API rejects individual mention exemptions", async () => {
	let writes = 0;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async () => {
				writes += 1;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "mentions",
			enabled: true,
			protectedRoleIds: ["100000000000000001"],
			allowedUserIds: ["200000000000000001"],
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /individual users/i);
	assert.equal(writes, 0);
});

test("automod strike API rejects strip and stores supported thresholds", async () => {
	const rejected = loadRoute("routes/api/data/guild-automod-strikes.js", {});
	const rejectedRes = makeRes();
	await rejected.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			strikes: 3,
			strikeAction: "strip",
		}),
		rejectedRes,
	);
	assert.equal(rejectedRes.statusCode, 400);
	assert.match(rejectedRes.body.error, /Unknown strike action/);

	let captured;
	const route = loadRoute("routes/api/data/guild-automod-strikes.js", {
		automodConfig: { upsert: async () => ({}) },
		automodStrikeConfig: {
			upsert: async (args) => {
				captured = args;
				return { id: "strike-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			strikes: 3,
			strikeAction: "timeout",
			duration: 60,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.action, "timeout");
	assert.equal(captured.create.duration, 60);
});

test("automod strike API ignores duration for non-timeout actions", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-strikes.js", {
		automodConfig: { upsert: async () => ({}) },
		automodStrikeConfig: {
			upsert: async (args) => {
				captured = args;
				return { id: "strike-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			strikes: 4,
			strikeAction: "kick",
			duration: 600,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.action, "kick");
	assert.equal(captured.create.duration, null);
});

test("automod filter API accepts gore with a confidence default", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "gore",
			enabled: true,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.threshold, 85);
	assert.equal(captured.create.enabled, true);
});

test("automod filter API gives account age a seven day default", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "accountage",
			enabled: true,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.threshold, 7);
	assert.equal(captured.create.enabled, true);
});

test("automod filter API clamps account age thresholds to 1-3650", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "accountage",
			enabled: true,
			threshold: 99999,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.threshold, 3650);
});

test("automod filter API clamps gore thresholds to 50-99", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "gore",
			enabled: true,
			threshold: 10,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.threshold, 50);
});

test("automod update converts a timeout duration string to seconds", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-update.js", {
		automodConfig: {
			upsert: async (args) => {
				captured = args;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			config: { punishmentDuration: "1h 30m" },
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.update.punishmentDuration, 5400);
});

test("automod update rejects an invalid timeout duration string", async () => {
	let writes = 0;
	const route = loadRoute("routes/api/data/guild-automod-update.js", {
		automodConfig: {
			upsert: async () => {
				writes++;
				return {};
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			config: { punishmentDuration: "soon" },
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /duration like 1h 30m/);
	assert.equal(writes, 0);
});

test("automod filter API converts a timeout duration string to seconds", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "caps",
			enabled: true,
			punishments: ["timeout"],
			punishmentsOverride: true,
			punishmentDuration: "2h",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.punishmentDuration, 7200);
});

test("automod filter API parses window and notify auto-delete durations", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}), update: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "spam",
			window: "5m",
			notifyDeleteAfter: "1h",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.window, 300);
	assert.equal(captured.create.notifyDeleteAfter, 3600);
});

test("automod filter API rejects an invalid window duration", async () => {
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}), update: async () => ({}) },
		automodFilter: { findUnique: async () => null },
	});
	const res = makeRes();
	await route.handler(
		makeReq({ guildId: "guild-1", action: "add", type: "spam", window: "abc" }),
		res,
	);
	assert.equal(res.statusCode, 400);
});

test("automod filter API stores a per-filter log channel and opt-out", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "links",
			enabled: true,
			logChannelId: "100000000000000001",
			logDisabled: true,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.logChannelId, "100000000000000001");
	assert.equal(captured.create.logDisabled, true);
});

test("automod filter API rejects an invalid log channel", async () => {
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: { findUnique: async () => null },
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "links",
			enabled: true,
			logChannelId: "not-a-channel",
		}),
		res,
	);
	assert.equal(res.statusCode, 400);
	assert.match(res.body.error, /log channel/i);
});

test("automod regex API updates log routing without changing the pattern", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-regex.js", {
		automodRegex: {
			update: async (args) => {
				captured = args;
				return { ...args.data };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "update",
			name: "rule-a",
			logChannelId: "100000000000000001",
			logDisabled: false,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.deepEqual(captured.data, {
		logChannelId: "100000000000000001",
		logDisabled: false,
	});
});

test("automod strike API converts a timeout duration string to seconds", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-strikes.js", {
		automodConfig: { upsert: async () => ({}) },
		automodStrikeConfig: {
			upsert: async (args) => {
				captured = args;
				return { id: "strike-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			strikes: 3,
			strikeAction: "timeout",
			duration: "30m",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.duration, 1800);
});

test("automod filter API accepts join delays and the default-avatar toggle", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});

	let res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "nojoinmessage",
			enabled: true,
			window: "2h",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.window, 7200);

	res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "noavatar",
			enabled: true,
			matchDefaultAvatar: false,
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.matchDefaultAvatar, false);
});

test("automod filter API parses a string false for the default-avatar toggle", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "noavatar",
			enabled: true,
			matchDefaultAvatar: "false",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.matchDefaultAvatar, false);
});

test("automod filter API stores DM settings", async () => {
	let captured;
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}) },
		automodFilter: {
			findUnique: async () => null,
			upsert: async (args) => {
				captured = args;
				return { id: "filter-1", ...args.create };
			},
		},
	});
	const res = makeRes();
	await route.handler(
		makeReq({
			guildId: "guild-1",
			action: "add",
			type: "links",
			enabled: true,
			dmEnabled: true,
			dmMessage: "Please read the rules: {reason}",
		}),
		res,
	);
	assert.equal(res.statusCode, 200);
	assert.equal(captured.create.dmEnabled, true);
	assert.equal(captured.create.dmMessage, "Please read the rules: {reason}");
});

function nativeClient(rules) {
	const guild = {
		id: "guild-1",
		members: { me: { permissions: { has: () => true } } },
		autoModerationRules: { fetch: async () => ({ find: () => null }), ...rules },
	};
	return { guilds: { fetch: async () => guild } };
}

test("automod filter API reports a native sync failure as a warning", async () => {
	const route = loadRoute("routes/api/data/guild-automod-filters.js", {
		automodConfig: { upsert: async () => ({}), update: async () => ({}), findUnique: async () => ({ enabled: true }) },
		automodFilter: {
			findUnique: async () => ({ type: "mentions", enabled: true, protectedRoleIds: ["100000000000000001"] }),
			upsert: async (args) => ({ id: "filter-1", enabled: true, ...args.update }),
			update: async () => ({}),
		},
	});
	const req = makeReq({ guildId: "guild-1", action: "add", type: "mentions", allowedRoleIds: [] });
	req.app.locals.client = nativeClient({ create: async () => { throw new Error("nope"); } });
	const res = makeRes();
	await route.handler(req, res);
	assert.equal(res.statusCode, 200);
	assert.equal(res.body.ok, true);
	assert.match(res.body.warning, /nope/);
});

test("automod update resyncs the native mention rule", async () => {
	let edited;
	const route = loadRoute("routes/api/data/guild-automod-update.js", {
		automodConfig: {
			upsert: async (args) => ({ guildId: "guild-1", ...args.update }),
			findUnique: async () => ({ enabled: false }),
		},
		automodFilter: {
			findUnique: async () => ({ type: "mentions", enabled: true, nativeRuleId: "rule-1", protectedRoleIds: ["100000000000000001"] }),
			update: async () => ({}),
		},
	});
	const req = makeReq({ guildId: "guild-1", config: { enabled: false } });
	req.app.locals.client = nativeClient({ edit: async (id, options) => { edited = options; return { id }; } });
	const res = makeRes();
	await route.handler(req, res);
	assert.equal(res.statusCode, 200);
	assert.equal(edited.enabled, false);
});
