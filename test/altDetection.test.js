const test = require("node:test");
const assert = require("node:assert/strict");

const detector = require("../lib/alt/detector");
const enforcer = require("../lib/alt/enforcer");
const notifier = require("../lib/alt/notifier");
const config = require("../lib/alt/config");

const GUILD = "123456789012345678";
const BANNED = "111111111111111111";
const TARGET = "222222222222222222";
const MIDDLE = "333333333333333333";

function baseConfig(overrides = {}) {
	return {
		...config.DEFAULTS,
		enabled: true,
		globalIpMatchingEnabled: true,
		banChecksEnabled: true,
		maxPathHops: 4,
		maxAccountsPerCheck: 100,
		maxAccountsPerInvestigation: 25,
		minConfidence: 50,
		allowIndirectDetection: true,
		notifyEnabled: false,
		autoEnforceEnabled: false,
		rules: config.defaultRules(GUILD),
		exemptions: [],
		...overrides,
	};
}

function fakeClient(members = []) {
	const memberMap = new Map(
		members.map((id) => [
			id,
			{ id, user: { bot: false }, roles: { cache: new Map() } },
		]),
	);
	const guild = {
		id: GUILD,
		name: "Test Guild",
		members: {
			cache: memberMap,
			fetch: async (id) => memberMap.get(id) || null,
		},
		channels: { cache: new Map(), fetch: async () => null },
	};
	return {
		user: { id: "999999999999999999" },
		guilds: { cache: new Map([[GUILD, guild]]), fetch: async () => guild },
		guild,
	};
}

function fakePrisma({ relationships = [], detections = [] } = {}) {
	const capture = { created: [], updated: [] };
	return {
		capture,
		altGuardConfig: { findUnique: async () => null },
		altRelationship: {
			findMany: async ({ where }) => {
				const id = where.OR[0].userAId || where.OR[1].userBId;
				return relationships.filter(
					(r) => r.userAId === id || r.userBId === id,
				);
			},
			upsert: async ({ create, update }) => ({
				id: "rel-updated",
				...create,
				...update,
			}),
			deleteMany: async () => ({ count: 0 }),
		},
		altEvidence: {
			findMany: async ({ where }) =>
				where?.pairKey?.in
					? [{ id: "evidence-1", type: "guild_ip" }]
					: [],
		},
		altObservation: { findMany: async () => [] },
		altBan: { findMany: async () => [] },
		altDetection: {
			findUnique: async ({ where }) =>
				detections.find((d) => d.dedupeKey === where.dedupeKey) || null,
			create: async ({ data }) => {
				capture.created.push(data);
				return { id: "det-1", ...data };
			},
			update: async ({ where, data }) => {
				capture.updated.push({ where, data });
				return { id: where.id, ...data };
			},
		},
		altAuditLog: { create: async () => ({}) },
		altNotification: { create: async () => ({ id: "notif-1" }) },
	};
}

test("detector creates a direct detection for a linked member", async () => {
	const client = fakeClient([TARGET]);
	const prisma = fakePrisma({
		relationships: [
			{
				id: "rel-1",
				pairKey: `${BANNED}:${TARGET}`,
				userAId: BANNED,
				userBId: TARGET,
				confidence: 90,
				types: ["global_ip", "shared_server"],
				hasDirectIp: true,
			},
		],
	});
	const result = await detector.detectForBan({
		client,
		prisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ globalIpWeight: 90, sharedServerWeight: 60 }),
	});
	assert.equal(result.detections, 1);
	const created = prisma.capture.created[0];
	assert.equal(created.targetUserId, TARGET);
	assert.equal(created.bannedUserId, BANNED);
	assert.equal(created.guildId, GUILD);
	assert.equal(created.confidence, 96);
	assert.equal(created.hops, 1);
	assert.equal(created.direct, true);
	assert.deepEqual(created.types.sort(), ["global_ip", "shared_server"]);
	assert.deepEqual(created.evidenceIds, ["evidence-1"]);
});

test("detector excludes global IP evidence when matching is off", async () => {
	const client = fakeClient([TARGET]);
	const prisma = fakePrisma({
		relationships: [
			{
				id: "rel-global",
				pairKey: `${BANNED}:${TARGET}`,
				userAId: BANNED,
				userBId: TARGET,
				confidence: 90,
				types: ["global_ip"],
				hasDirectIp: true,
			},
		],
	});
	const result = await detector.detectForBan({
		client,
		prisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ globalIpMatchingEnabled: false }),
	});
	assert.equal(result.detections, 0);

	const localPrisma = fakePrisma({
		relationships: [
			{
				id: "rel-local",
				pairKey: `${BANNED}:${TARGET}`,
				userAId: BANNED,
				userBId: TARGET,
				confidence: 90,
				types: ["guild_ip"],
				hasDirectIp: true,
			},
		],
	});
	const localResult = await detector.detectForBan({
		client,
		prisma: localPrisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ globalIpMatchingEnabled: false }),
	});
	assert.equal(localResult.detections, 1);
	assert.equal(localPrisma.capture.created[0].confidence, 90);
	assert.deepEqual(localPrisma.capture.created[0].types, ["guild_ip"]);
});

test("detector uses multiplicative path confidence for indirect links", async () => {
	const client = fakeClient([TARGET]);
	const prisma = fakePrisma({
		relationships: [
			{
				id: "rel-1",
				pairKey: `${BANNED}:${MIDDLE}`,
				userAId: BANNED,
				userBId: MIDDLE,
				confidence: 90,
				types: ["global_ip"],
				hasDirectIp: true,
			},
			{
				id: "rel-2",
				pairKey: `${MIDDLE}:${TARGET}`,
				userAId: MIDDLE,
				userBId: TARGET,
				confidence: 60,
				types: ["shared_server"],
				hasDirectIp: false,
			},
		],
	});
	const result = await detector.detectForBan({
		client,
		prisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ globalIpWeight: 90, sharedServerWeight: 60 }),
	});
	assert.equal(result.detections, 1);
	const created = prisma.capture.created[0];
	assert.equal(created.confidence, 54);
	assert.equal(created.hops, 2);
	assert.equal(created.direct, false);
});

test("detector skips indirect links when indirect detection is disabled", async () => {
	const client = fakeClient([TARGET]);
	const prisma = fakePrisma({
		relationships: [
			{
				id: "rel-1",
				pairKey: `${BANNED}:${MIDDLE}`,
				userAId: BANNED,
				userBId: MIDDLE,
				confidence: 90,
				types: ["global_ip"],
				hasDirectIp: true,
			},
			{
				id: "rel-2",
				pairKey: `${MIDDLE}:${TARGET}`,
				userAId: MIDDLE,
				userBId: TARGET,
				confidence: 90,
				types: ["shared_server"],
				hasDirectIp: false,
			},
		],
	});
	const result = await detector.detectForBan({
		client,
		prisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ allowIndirectDetection: false }),
	});
	assert.equal(result.detections, 0);
});

test("detector skips exempt members", async () => {
	const client = fakeClient([TARGET]);
	const prisma = fakePrisma({
		relationships: [
			{
				id: "rel-1",
				pairKey: `${BANNED}:${TARGET}`,
				userAId: BANNED,
				userBId: TARGET,
				confidence: 90,
				types: ["global_ip"],
				hasDirectIp: true,
			},
		],
	});
	const result = await detector.detectForBan({
		client,
		prisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({
			exemptions: [{ targetType: "user", targetId: TARGET, scope: "all" }],
		}),
	});
	assert.equal(result.detections, 0);
});

test("detector supports unlimited traversal when maxPathHops is -1", async () => {
	const chain = [
		BANNED,
		"444444444444444441",
		"444444444444444442",
		"444444444444444443",
		"444444444444444444",
		"444444444444444445",
		TARGET,
	];
	const relationships = [];
	for (let i = 0; i < chain.length - 1; i++) {
		relationships.push({
			id: `rel-chain-${i}`,
			pairKey: `${chain[i]}:${chain[i + 1]}`,
			userAId: chain[i],
			userBId: chain[i + 1],
			confidence: 90,
			types: ["guild_ip"],
			hasDirectIp: true,
		});
	}
	const client = fakeClient([TARGET]);
	const limited = await detector.detectForBan({
		client,
		prisma: fakePrisma({ relationships }),
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ maxPathHops: 4 }),
	});
	assert.equal(limited.detections, 0);

	const unlimited = await detector.detectForBan({
		client,
		prisma: fakePrisma({ relationships }),
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ maxPathHops: -1 }),
	});
	assert.equal(unlimited.detections, 1);
	assert.equal(unlimited.incomplete, false);
});

test("detector records incomplete investigations when the candidate limit is hit", async () => {
	const other = "555555555555555555";
	const client = fakeClient([TARGET, other]);
	const prisma = fakePrisma({
		relationships: [
			{
				id: "rel-a",
				pairKey: `${BANNED}:${TARGET}`,
				userAId: BANNED,
				userBId: TARGET,
				confidence: 90,
				types: ["guild_ip"],
				hasDirectIp: true,
			},
			{
				id: "rel-b",
				pairKey: `${BANNED}:${other}`,
				userAId: BANNED,
				userBId: other,
				confidence: 85,
				types: ["guild_ip"],
				hasDirectIp: true,
			},
		],
	});
	const result = await detector.detectForBan({
		client,
		prisma,
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ maxAccountsPerInvestigation: 1 }),
	});
	assert.equal(result.detections, 1);
	assert.equal(result.incomplete, true);
	assert.ok(result.reasons.includes("investigation-cap"));
});

test("canEnforce respects weak-only and indirect enforcement settings", () => {
	const weak = {
		targetUserId: TARGET,
		confidence: 95,
		confidenceLabel: "high",
		hops: 1,
		types: ["shared_server"],
	};
	const indirect = {
		targetUserId: TARGET,
		confidence: 95,
		confidenceLabel: "high",
		hops: 2,
		types: ["guild_ip"],
	};
	const rule = {
		enabled: true,
		action: "ban",
		requireReview: false,
		allowIndirect: false,
		allowWeakAlone: false,
	};
	const cfg = baseConfig({ autoEnforceEnabled: true });
	assert.equal(enforcer.canEnforce({ config: cfg, rule, detection: weak }), false);
	assert.equal(
		enforcer.canEnforce({
			config: cfg,
			rule: { ...rule, allowWeakAlone: true },
			detection: weak,
		}),
		true,
	);
	assert.equal(
		enforcer.canEnforce({
			config: { ...cfg, allowWeakAlone: true },
			rule,
			detection: weak,
		}),
		true,
	);
	assert.equal(
		enforcer.canEnforce({
			config: cfg,
			rule: { ...rule, allowIndirect: true },
			detection: indirect,
		}),
		false,
	);
	assert.equal(
		enforcer.canEnforce({
			config: { ...cfg, allowIndirectEnforcement: true },
			rule: { ...rule, allowIndirect: true },
			detection: indirect,
		}),
		true,
	);
	assert.equal(
		enforcer.canEnforceManual({
			config: cfg,
			rule,
			detection: weak,
			roleIds: [],
		}),
		true,
	);
});

test("canEnforce respects opt-in, review, indirect, global-IP-alone and exemptions", () => {
	const detection = {
		targetUserId: TARGET,
		confidence: 95,
		confidenceLabel: "high",
		hops: 1,
		types: ["global_ip", "shared_server"],
	};
	const rule = {
		enabled: true,
		action: "ban",
		requireReview: false,
		allowIndirect: false,
	};
	const cfg = baseConfig({ autoEnforceEnabled: true });
	assert.equal(enforcer.canEnforce({ config: cfg, rule, detection }), true);
	assert.equal(
		enforcer.canEnforce({ config: { ...cfg, autoEnforceEnabled: false }, rule, detection }),
		false,
	);
	assert.equal(
		enforcer.canEnforce({ config: cfg, rule: { ...rule, requireReview: true }, detection }),
		false,
	);
	assert.equal(
		enforcer.canEnforce({
			config: cfg,
			rule,
			detection: { ...detection, hops: 2 },
		}),
		false,
	);
	assert.equal(
		enforcer.canEnforce({
			config: cfg,
			rule,
			detection: { ...detection, types: ["global_ip"] },
		}),
		false,
	);
	assert.equal(
		enforcer.canEnforce({
			config: cfg,
			rule,
			detection: { ...detection, types: ["shared_server", "join_timing"] },
		}),
		false,
	);
	assert.equal(
		enforcer.canEnforce({
			config: {
				...cfg,
				exemptions: [{ targetType: "user", targetId: TARGET, scope: "all" }],
			},
			rule,
			detection,
		}),
		false,
	);
});

test("notification formatting and channel resolution", () => {
	const text = notifier.formatDetection({
		detection: {
			targetUserId: TARGET,
			confidence: 78,
			confidenceLabel: "medium",
			hops: 2,
			types: ["global_ip", "shared_server"],
			pathUserIds: [BANNED, MIDDLE, TARGET],
		},
		bannedUserId: BANNED,
		guildName: "Test Guild",
	});
	assert.match(text, /78% \(medium\)/);
	assert.match(text, /2 hops/);
	assert.match(text, /global_ip, shared_server/);
	assert.match(text, new RegExp(`<@${BANNED}> -> <@${MIDDLE}> -> <@${TARGET}>`));
	assert.equal(
		notifier.resolveChannelId({ notifyChannelId: "1", logChannelId: "2" }),
		"1",
	);
	assert.equal(notifier.resolveChannelId({ logChannelId: "2" }), "2");
	assert.equal(
		notifier.resolveChannelId(null, { modLogChannelId: "3" }),
		"3",
	);
});

test("a relationship discovered after the original ban creates a later detection", async () => {
	const client = fakeClient([TARGET]);
	const first = await detector.detectForBan({
		client,
		prisma: fakePrisma(),
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ globalIpWeight: 90 }),
	});
	assert.equal(first.detections, 0);

	const second = await detector.detectForBan({
		client,
		prisma: fakePrisma({
			relationships: [
				{
					id: "rel-late",
					pairKey: `${BANNED}:${TARGET}`,
					userAId: BANNED,
					userBId: TARGET,
					confidence: 90,
					types: ["guild_ip"],
					hasDirectIp: true,
				},
			],
		}),
		guildId: GUILD,
		bannedUserId: BANNED,
		config: baseConfig({ guildIpWeight: 90 }),
	});
	assert.equal(second.detections, 1);
});
