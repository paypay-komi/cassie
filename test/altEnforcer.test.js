const test = require("node:test");
const assert = require("node:assert/strict");

const enforcer = require("../lib/alt/enforcer");

const CONFIG = {
	autoEnforceEnabled: true,
	allowIndirectEnforcement: true,
	allowGlobalIpAlone: false,
	allowWeakAlone: true,
	exemptions: [],
};
const RULE = {
	enabled: true,
	action: "timeout",
	durationMinutes: 5,
	requireReview: false,
	allowIndirect: true,
	allowWeakAlone: true,
};

function makeDetection(overrides = {}) {
	return {
		id: "det-1",
		targetUserId: "222222222222222222",
		confidence: 90,
		confidenceLabel: "high",
		hops: 1,
		types: ["guild_ip"],
		status: "notified",
		...overrides,
	};
}

function makePrisma({ claimCount = 1 } = {}) {
	const calls = [];
	return {
		calls,
		altDetection: {
			findUnique: async () => ({ status: "notified" }),
			updateMany: async (args) => {
				calls.push({ kind: "updateMany", args });
				return { count: claimCount };
			},
			update: async (args) => {
				calls.push({ kind: "update", args });
				return args;
			},
		},
		altAuditLog: {
			create: async (args) => {
				calls.push({ kind: "audit", args });
				return args;
			},
		},
	};
}

function makeGuild(member) {
	return {
		id: "123456789012345678",
		name: "Test Guild",
		members: {
			me: {},
			cache: new Map([[member.id, member]]),
			fetch: async () => member,
		},
	};
}

function makeMember(overrides = {}) {
	return {
		id: "222222222222222222",
		roles: { cache: new Map() },
		moderatable: true,
		timeout: async () => {},
		...overrides,
	};
}

test("permissionReason reports role hierarchy and permission failures", () => {
	const guild = makeGuild(makeMember());
	assert.match(
		enforcer.permissionReason({
			guild,
			member: { moderatable: false },
			action: "timeout",
			client: { user: { id: "bot" } },
		}),
		/timeout/,
	);
	assert.match(
		enforcer.permissionReason({
			guild,
			member: { kickable: false },
			action: "kick",
			client: { user: { id: "bot" } },
		}),
		/kick/,
	);
	assert.match(
		enforcer.permissionReason({
			guild,
			member: { bannable: false },
			action: "ban",
			client: { user: { id: "bot" } },
		}),
		/ban/,
	);
	assert.equal(
		enforcer.permissionReason({
			guild,
			member: makeMember(),
			action: "timeout",
			client: { user: { id: "bot" } },
		}),
		null,
	);
});

test("applyDetection prevents duplicate action claims", async () => {
	const prisma = makePrisma({ claimCount: 0 });
	const result = await enforcer.applyDetection({
		client: { user: { id: "bot" } },
		prisma,
		guild: makeGuild(makeMember()),
		detection: makeDetection(),
		config: CONFIG,
		rule: RULE,
		manual: true,
		reviewerId: "moderator",
	});
	assert.equal(result.applied, null);
	assert.match(result.reason, /in progress/);
	assert.ok(!prisma.calls.some((call) => call.kind === "update"));
});

test("failed Discord actions release the claim and do not mark actioned", async () => {
	const prisma = makePrisma({ claimCount: 1 });
	const member = makeMember({
		timeout: async () => {
			throw new Error("Missing Permissions");
		},
	});
	const result = await enforcer.applyDetection({
		client: { user: { id: "bot" } },
		prisma,
		guild: makeGuild(member),
		detection: makeDetection(),
		config: CONFIG,
		rule: RULE,
		manual: true,
		reviewerId: "moderator",
	});
	assert.equal(result.applied, null);
	assert.match(result.reason, /Missing Permissions/);
	assert.ok(
		!prisma.calls.some(
			(call) =>
				call.kind === "update" && call.args?.data?.status === "actioned",
		),
	);
	assert.ok(
		prisma.calls.some(
			(call) =>
				call.kind === "updateMany" && call.args?.data?.status === "notified",
		),
		"claim should be released back to the previous status",
	);
});

test("successful manual action marks the detection actioned", async () => {
	const prisma = makePrisma({ claimCount: 1 });
	const result = await enforcer.applyDetection({
		client: { user: { id: "bot" } },
		prisma,
		guild: makeGuild(makeMember()),
		detection: makeDetection(),
		config: CONFIG,
		rule: RULE,
		manual: true,
		reviewerId: "moderator",
	});
	assert.equal(result.applied, "timeout");
	assert.ok(
		prisma.calls.some(
			(call) =>
				call.kind === "update" && call.args?.data?.status === "actioned",
		),
	);
});