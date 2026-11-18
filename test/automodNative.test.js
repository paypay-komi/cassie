const test = require("node:test");
const assert = require("node:assert/strict");
const native = require("../lib/automodNative");

function mockGuild(overrides = {}) {
	const calls = { create: [], edit: [], delete: [], fetch: 0 };
	const guild = {
		id: "guild-1",
		members: { me: { permissions: { has: () => true } } },
		autoModerationRules: {
			async fetch() {
				calls.fetch += 1;
				return { find: () => null };
			},
			async create(options) {
				calls.create.push(options);
				return { id: "rule-created" };
			},
			async edit(id, options) {
				calls.edit.push({ id, options });
				return { id };
			},
			async delete(id) {
				calls.delete.push(id);
				return {};
			},
		},
		...overrides,
	};
	return { guild, calls };
}

function mockPrisma() {
	const updates = [];
	return {
		updates,
		automodFilter: {
			async update(args) {
				updates.push(args);
				return args;
			},
		},
	};
}

test("buildMentionRuleOptions returns null without protected roles", () => {
	assert.equal(
		native.buildMentionRuleOptions(
			{ enabled: true, protectedRoleIds: [] },
			{ enabled: true },
		),
		null,
	);
});

test("buildMentionRuleOptions builds a blocked keyword regex rule", () => {
	const options = native.buildMentionRuleOptions(
		{
			enabled: true,
			protectedRoleIds: ["1", "1", "2"],
			allowedRoleIds: ["9", "9", "10"],
		},
		{ enabled: true, logChannelId: "log-1" },
	);

	assert.equal(options.triggerType, 1);
	assert.equal(options.eventType, 1);
	assert.deepEqual(options.triggerMetadata.regexPatterns, [
		"<@&1>",
		"<@&2>",
	]);
	assert.deepEqual(options.exemptRoles, ["9", "10"]);
	assert.equal(options.enabled, true);
	assert.equal(options.actions[0].type, 1);
	assert.equal(options.actions[1].type, 2);
	assert.equal(options.actions[1].metadata.channel, "log-1");
});

test("buildMentionRuleOptions caps Discord role limits", () => {
	const options = native.buildMentionRuleOptions(
		{
			enabled: true,
			protectedRoleIds: Array.from({ length: 12 }, (_, i) => String(i)),
			allowedRoleIds: Array.from({ length: 25 }, (_, i) => String(i)),
		},
		{ enabled: false },
	);

	assert.equal(options.triggerMetadata.regexPatterns.length, 10);
	assert.equal(options.exemptRoles.length, 20);
	assert.equal(options.enabled, false);
});

test("syncMentionRule creates a rule and stores its ID", async () => {
	const { guild, calls } = mockGuild();
	const prisma = mockPrisma();

	const rule = await native.syncMentionRule(
		prisma,
		guild,
		{ enabled: true, protectedRoleIds: ["1"], allowedRoleIds: [] },
		{ enabled: true },
	);

	assert.equal(rule.id, "rule-created");
	assert.equal(calls.create.length, 1);
	assert.equal(prisma.updates.at(-1).data.nativeRuleId, "rule-created");
});

test("syncMentionRule edits the stored rule instead of creating a duplicate", async () => {
	const { guild, calls } = mockGuild();
	const prisma = mockPrisma();

	const rule = await native.syncMentionRule(
		prisma,
		guild,
		{
			enabled: true,
			nativeRuleId: "rule-existing",
			protectedRoleIds: ["1"],
		},
		{ enabled: true },
	);

	assert.equal(rule.id, "rule-existing");
	assert.equal(calls.create.length, 0);
	assert.equal(calls.edit[0].id, "rule-existing");
});

test("syncMentionRule removes the native rule when no roles are protected", async () => {
	const { guild, calls } = mockGuild();
	const prisma = mockPrisma();

	const rule = await native.syncMentionRule(
		prisma,
		guild,
		{ enabled: false, nativeRuleId: "rule-existing", protectedRoleIds: [] },
		{ enabled: true },
	);

	assert.equal(rule, null);
	assert.deepEqual(calls.delete, ["rule-existing"]);
	assert.equal(prisma.updates.at(-1).data.nativeRuleId, null);
});
