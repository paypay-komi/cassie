// Coverage for alt detection dashboard parity and required verification.
const test = require("node:test");
const assert = require("node:assert/strict");

const altConfig = require("../lib/alt/config");
const enforcer = require("../lib/alt/enforcer");
const unverified = require("../lib/unverifiedCheck");

const DB_PATH = require.resolve("../db");
const GUARD_PATH = require.resolve("../lib/guildGuard");
const ROUTE_PATH = require.resolve("../routes/api/data/guild-altdetect");
const GUILD = "123456789012345678";

function loadRoute(prisma) {
	const saved = [DB_PATH, GUARD_PATH, ROUTE_PATH].map((p) => [p, require.cache[p]]);
	const stub = (p, exports) => {
		require.cache[p] = { id: p, filename: p, loaded: true, exports };
	};
	stub(DB_PATH, { prisma });
	stub(GUARD_PATH, { requireGuildAccess: async () => ({ ok: true }) });
	delete require.cache[ROUTE_PATH];
	const route = require(ROUTE_PATH);
	for (const [p, entry] of saved) {
		if (entry) require.cache[p] = entry;
		else delete require.cache[p];
	}
	return route;
}

async function call(route, body) {
	const res = {
		statusCode: 200,
		status(code) {
			this.statusCode = code;
			return this;
		},
		json(payload) {
			this.body = payload;
			return this;
		},
	};
	await route.handler(
		{
			session: { user: { id: "mod" } },
			body: { guildId: GUILD, ...body },
			app: { locals: { client: {} } },
		},
		res,
	);
	return res;
}

function prismaMock(overrides = {}) {
	const cfg = {
		...altConfig.DEFAULTS,
		guildId: GUILD,
		rules: [{ id: "r1", minConfidence: 0, maxConfidence: 100, action: "none" }],
		exemptions: [],
		...overrides,
	};
	const calls = {};
	return {
		calls,
		altDetectionConfig: {
			findUnique: async () => cfg,
			upsert: async () => cfg,
		},
		altGuardConfig: {
			updateMany: async (args) => {
				calls.mirror = args.data;
				return { count: 1 };
			},
		},
		altEnforcementRule: {
			create: async ({ data }) => {
				if (data.minConfidence === 0) {
					throw Object.assign(new Error("dup"), { code: "P2002" });
				}
				return data;
			},
		},
		altDetection: {
			findMany: async (args) => {
				calls.find = args.where;
				return [];
			},
			count: async ({ where }) => (where.status ? 2 : 9),
		},
		altBan: { count: async () => 1, findMany: async () => [] },
	};
}

test("blank rule timeout falls back to 60 minutes", async () => {
	altConfig.invalidate();
	const route = loadRoute(prismaMock({ requireReview: false }));
	const res = await call(route, {
		action: "rule-save",
		minConfidence: 50,
		maxConfidence: null,
		ruleAction: "timeout",
		durationMinutes: null,
	});
	assert.equal(res.body.ok, true);
	assert.equal(res.body.rule.durationMinutes, 60);
	assert.equal(res.body.rule.maxConfidence, 59);
	assert.equal(res.body.rule.requireReview, false);
});

test("adding a duplicate rule returns 409", async () => {
	altConfig.invalidate();
	const route = loadRoute(prismaMock());
	const res = await call(route, { action: "rule-save", minConfidence: 0 });
	assert.equal(res.statusCode, 409);
});

test("load filters detections by status on the server", async () => {
	const prisma = prismaMock();
	const route = loadRoute(prisma);
	const res = await call(route, { action: "load", detectionStatus: "dismissed" });
	assert.equal(res.body.ok, true);
	assert.deepEqual(prisma.calls.find, { guildId: GUILD, status: "dismissed" });
	assert.equal(res.body.detectionTotal, 2);
	assert.equal(res.body.stats.detections, 9);
	const bad = await call(route, { action: "load", detectionStatus: "nope" });
	assert.equal(bad.statusCode, 400);
});

test("legacy alt switch is mirrored only when the master switch changes", async () => {
	const prisma = prismaMock({ enabled: true });
	const route = loadRoute(prisma);
	await call(route, { action: "save", enabled: true, globalIpMatchingEnabled: false });
	assert.equal(prisma.calls.mirror.altDetectionEnabled, undefined);
	await call(route, { action: "save", enabled: false });
	assert.equal(prisma.calls.mirror.altDetectionEnabled, false);
});

test("confirmed exemptions match only confirmed links", () => {
	const cfg = { exemptions: [{ targetType: "user", targetId: "u", scope: "confirmed" }] };
	assert.equal(altConfig.isExempt(cfg, "u", [], "high", { confidence: 100 }), true);
	assert.equal(altConfig.isExempt(cfg, "u", [], "high", { confidence: 90, types: ["manual"] }), true);
	assert.equal(altConfig.isExempt(cfg, "u", [], "high", { confidence: 90 }), false);
});

test("canEnforce falls back to the guild review default", () => {
	const detection = { targetUserId: "u", confidence: 90, confidenceLabel: "high", hops: 1, types: ["guild_ip"] };
	const rule = { enabled: true, action: "ban" };
	assert.equal(enforcer.canEnforce({ config: { autoEnforceEnabled: true, requireReview: true }, rule, detection }), false);
	assert.equal(enforcer.canEnforce({ config: { autoEnforceEnabled: true, requireReview: false }, rule, detection }), true);
});

function unverifiedSetup({ cfg = {}, record = { status: "pending" }, member = {} } = {}) {
	const state = { jobs: [], logs: [], kicked: 0, dms: 0 };
	const config = {
		guildId: GUILD,
		enabled: true,
		verificationEnabled: true,
		verificationRequired: true,
		unverifiedAction: "kick",
		unverifiedGraceDays: 1,
		exemptions: [],
		...cfg,
	};
	const target = {
		id: "u1",
		user: { bot: false },
		roles: { cache: new Map() },
		permissions: { has: () => false },
		kick: async () => state.kicked++,
		send: async () => state.dms++,
		...member,
	};
	const guild = {
		id: GUILD,
		name: "Guild",
		ownerId: "owner",
		members: { fetch: async () => target },
		channels: { cache: new Map(), fetch: async () => null },
	};
	const prisma = {
		altGuardConfig: { findUnique: async () => config },
		altJob: { create: async ({ data }) => state.jobs.push(data) },
		memberVerification: { findUnique: async () => record },
		verificationLog: {
			findFirst: async () => state.logs[0] || null,
			create: async ({ data }) => state.logs.push(data),
		},
	};
	const client = { db: { prisma }, guilds: { cache: new Map([[GUILD, guild]]) } };
	return { state, config, prisma, client };
}

const DAY = 24 * 60 * 60 * 1000;

test("required verification schedules and kicks after the grace period", async () => {
	const { state, config, prisma, client } = unverifiedSetup();
	const joinedAt = Date.now() - 2 * DAY;
	const payload = { guildId: GUILD, userId: "u1", joinedAt };
	await unverified.schedule(prisma, config, payload);
	assert.equal(state.jobs[0].runAt.getTime(), joinedAt + DAY);
	assert.equal((await unverified.runCheck(client, payload)).applied, "kick");
	assert.equal((await unverified.runCheck(client, payload)).reason, "already_done");
	assert.equal(state.kicked, 1);
});

test("required verification skips verified, exempt, and disabled cases", async () => {
	const payload = { guildId: GUILD, userId: "u1", joinedAt: Date.now() - 2 * DAY };
	const cases = [
		[{ record: { status: "verified" } }, "verified"],
		[{ record: null }, "no_record"],
		[{ cfg: { verificationRequired: false } }, "disabled"],
		[{ cfg: { exemptions: [{ targetType: "user", targetId: "u1" }] } }, "exempt"],
		[{ cfg: { unverifiedGraceDays: 5 } }, "rescheduled"],
	];
	for (const [opts, reason] of cases) {
		const { state, client } = unverifiedSetup(opts);
		assert.equal((await unverified.runCheck(client, payload)).reason, reason);
		assert.equal(state.kicked, 0);
	}
});
