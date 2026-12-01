const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const EVAL = path.join(ROOT, "lib", "roleRequirementEvaluator.js");
const PRISMA = path.join(ROOT, "prisma", "client.js");

const AST = {
	type: "condition",
	metric: "messageCount",
	operator: ">=",
	value: 1,
};

function withPrisma(prisma, fn) {
	const oldEval = require.cache[EVAL];
	const oldPrisma = require.cache[PRISMA];
	require.cache[PRISMA] = {
		id: PRISMA,
		filename: PRISMA,
		loaded: true,
		exports: prisma,
	};
	delete require.cache[EVAL];
	const evaluator = require(EVAL);
	return Promise.resolve(fn(evaluator)).finally(() => {
		if (oldEval) require.cache[EVAL] = oldEval;
		else delete require.cache[EVAL];
		if (oldPrisma) require.cache[PRISMA] = oldPrisma;
		else delete require.cache[PRISMA];
	});
}

function makePrisma({ requirements, deleted }) {
	return {
		guildMemberActivity: {
			findUnique: async () => ({ messageCount: 5, voiceSeconds: 0 }),
		},
		guildMemberRoleRequirement: {
			findMany: async () => requirements,
			deleteMany: async (args) => {
				deleted.push(args);
				return { count: 1 };
			},
		},
	};
}

function makeGuild({ roleExists, addError }) {
	const added = [];
	const role = { id: "missing-role" };
	return {
		id: "guild-1",
		roles: {
			cache: new Map(roleExists ? [[role.id, role]] : []),
			fetch: async () => (roleExists ? role : null),
		},
		members: {
			fetch: async () => ({
				id: "member-1",
				joinedTimestamp: Date.now() - 10 * 86400000,
				roles: {
					cache: { map: () => [] },
					add: async (id) => {
						if (addError) throw addError;
						added.push(id);
					},
				},
			}),
		},
		added,
	};
}

test("handleRoleAssignment removes stale requirements for deleted roles", async () => {
	const deleted = [];
	const prisma = makePrisma({
		requirements: [{ id: "req-1", roleId: "missing-role", ast: AST }],
		deleted,
	});
	await withPrisma(prisma, async (evaluator) => {
		const guild = makeGuild({ roleExists: false });
		await evaluator.handleRoleAssignment(guild, "member-1");
		assert.equal(guild.added.length, 0);
		assert.equal(deleted.length, 1);
		assert.equal(deleted[0].where.id, "req-1");
	});
});

test("handleRoleAssignment cleans up a role that disappears during add", async () => {
	const deleted = [];
	const prisma = makePrisma({
		requirements: [{ id: "req-1", roleId: "missing-role", ast: AST }],
		deleted,
	});
	await withPrisma(prisma, async (evaluator) => {
		const guild = makeGuild({
			roleExists: true,
			addError: Object.assign(new Error("Unknown Role"), { code: 10011 }),
		});
		await evaluator.handleRoleAssignment(guild, "member-1");
		assert.equal(deleted.length, 1);
	});
});

test("handleRoleAssignment still assigns valid roles", async () => {
	const deleted = [];
	const prisma = makePrisma({
		requirements: [{ id: "req-1", roleId: "missing-role", ast: AST }],
		deleted,
	});
	await withPrisma(prisma, async (evaluator) => {
		const guild = makeGuild({ roleExists: true });
		await evaluator.handleRoleAssignment(guild, "member-1");
		assert.deepEqual(guild.added, ["missing-role"]);
		assert.equal(deleted.length, 0);
	});
});