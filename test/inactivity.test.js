// Regression coverage for the inactivity engine's pure helpers.
const test = require("node:test");
const assert = require("node:assert/strict");
const inactivity = require("../lib/inactivity");

function member(overrides = {}) {
	return {
		id: overrides.id || "u1",
		user: { bot: overrides.bot || false },
		roles: {
			cache: { has: (id) => (overrides.roles || []).includes(id) },
		},
		permissions: {
			has: (perm) => (overrides.perms || []).includes(perm),
		},
	};
}

test("clamp helpers apply defaults and bounds", () => {
	assert.equal(inactivity.clampThresholdDays(undefined), 14);
	assert.equal(inactivity.clampThresholdDays(0), 1);
	assert.equal(inactivity.clampThresholdDays(99999), 3650);
	assert.equal(inactivity.clampIntervalDays(undefined), 7);
	assert.equal(inactivity.clampIntervalDays(500), 90);
	assert.equal(inactivity.clampBanDeleteSeconds(undefined), 604800);
	assert.equal(inactivity.clampBanDeleteSeconds(-5), 0);
	assert.equal(inactivity.clampBanDeleteSeconds(99999999), 604800);
});

test("computeLastActive uses the most recent of message, voice and join", () => {
	const activity = {
		lastMessageAt: new Date("2026-01-01T00:00:00Z"),
		lastVoiceAt: new Date("2026-02-01T00:00:00Z"),
	};
	const joinedAt = new Date("2025-12-01T00:00:00Z");
	assert.equal(
		inactivity.computeLastActive(activity, joinedAt).toISOString(),
		"2026-02-01T00:00:00.000Z",
	);
	// Falls back to join date when there is no activity.
	assert.equal(
		inactivity.computeLastActive(null, joinedAt).toISOString(),
		joinedAt.toISOString(),
	);
	assert.equal(inactivity.computeLastActive(null, null), null);
});

test("computeLastActive never flags time before tracking started", () => {
	// Long-time member who has not messaged since monitoring was enabled.
	const joinedAt = new Date("2024-01-01T00:00:00Z");
	const trackingSince = new Date("2026-06-01T00:00:00Z");
	const lastActive = inactivity.computeLastActive(null, joinedAt, trackingSince);
	assert.equal(lastActive.toISOString(), trackingSince.toISOString());

	// A brand-new server would otherwise mark everyone inactive immediately.
	const now = trackingSince.getTime() + 1000;
	const cls = inactivity.classifyMember({
		lastActiveAt: lastActive,
		now,
		thresholdDays: 14,
	});
	assert.equal(cls.inactive, false);

	// A real message after tracking started still wins.
	const withMessage = inactivity.computeLastActive(
		{ lastMessageAt: new Date("2026-06-10T00:00:00Z") },
		joinedAt,
		trackingSince,
	);
	assert.equal(withMessage.toISOString(), "2026-06-10T00:00:00.000Z");
});

test("classifyMember flags members past the threshold", () => {
	const now = new Date("2026-03-01T00:00:00Z").getTime();
	const recent = inactivity.classifyMember({
		lastActiveAt: new Date("2026-02-25T00:00:00Z"),
		now,
		thresholdDays: 14,
	});
	assert.equal(recent.inactive, false);
	assert.equal(recent.inactiveDays, 4);

	const stale = inactivity.classifyMember({
		lastActiveAt: new Date("2026-02-01T00:00:00Z"),
		now,
		thresholdDays: 14,
	});
	assert.equal(stale.inactive, true);
	assert.equal(stale.inactiveDays, 28);

	const never = inactivity.classifyMember({
		lastActiveAt: null,
		now,
		thresholdDays: 14,
	});
	assert.equal(never.inactive, true);
	assert.equal(never.inactiveDays, null);
});

test("resolveActions lets ban supersede kick and jail", () => {
	assert.deepEqual(
		inactivity.resolveActions({ actionNotify: true, actionBan: true, actionKick: true, actionJail: true }),
		["notify", "ban"],
	);
	assert.deepEqual(
		inactivity.resolveActions({ actionJail: true, actionKick: true }),
		["jail", "kick"],
	);
	assert.deepEqual(inactivity.resolveActions({ actionNotify: true }), ["notify"]);
	assert.deepEqual(inactivity.resolveActions({}), []);
});

test("isInactivityExempt covers bots, owner, staff and lists", () => {
	const guild = { ownerId: "owner" };
	assert.equal(
		inactivity.isInactivityExempt({ member: member({ bot: true }), cfg: {}, guild }).reason,
		"bot",
	);
	assert.equal(
		inactivity.isInactivityExempt({
			member: member({ id: "owner" }),
			cfg: { exemptStaff: true },
			guild,
		}).reason,
		"server owner",
	);
	assert.equal(
		inactivity.isInactivityExempt({
			member: member({ perms: ["Administrator"] }),
			cfg: { exemptStaff: true },
			guild,
		}).reason,
		"administrator",
	);
	assert.equal(
		inactivity.isInactivityExempt({
			member: member({ perms: ["ManageMessages"] }),
			cfg: { exemptStaff: true },
			guild,
		}).reason,
		"manage messages",
	);
	// Staff exemption can be turned off.
	assert.equal(
		inactivity.isInactivityExempt({
			member: member({ perms: ["Administrator"] }),
			cfg: { exemptStaff: false },
			guild,
		}).exempt,
		false,
	);
	assert.equal(
		inactivity.isInactivityExempt({
			member: member({ id: "u9" }),
			cfg: {},
			guild,
			exemptions: [{ targetType: "user", targetId: "u9" }],
		}).reason,
		"exempt user",
	);
	assert.equal(
		inactivity.isInactivityExempt({
			member: member({ roles: ["role1"] }),
			cfg: {},
			guild,
			exemptions: [{ targetType: "role", targetId: "role1" }],
		}).reason,
		"exempt role",
	);
});

test("renderNotifyTemplate falls back to the default and fills placeholders", () => {
	const rendered = inactivity.renderNotifyTemplate("Hi {user}, {days}d in {guild} (limit {threshold}).", {
		user: "<@1>",
		days: 20,
		guild: "Test",
		threshold: 14,
	});
	assert.equal(rendered, "Hi <@1>, 20d in Test (limit 14).");
	assert.match(
		inactivity.renderNotifyTemplate("", { guild: "G", days: 1, threshold: 2 }),
		/inactive/i,
	);
});

test("formatCounts summarises the scan counts", () => {
	assert.equal(inactivity.formatCounts({}), "no actions");
	assert.equal(
		inactivity.formatCounts({ notified: 2, jailed: 1, kicked: 0, banned: 3, failed: 1 }),
		"2 notified, 1 jailed, 3 banned, 1 failed",
	);
});

test("unavailable guild schedules the next scan instead of warning every tick", async () => {
	let update = null;
	const prisma = {
		automodInactivityConfig: {
			findUnique: async () => ({
				guildId: "g1",
				enabled: true,
				autoPurgeEnabled: true,
				scanIntervalDays: 7,
				thresholdDays: 14,
			}),
			update: async (args) => {
				update = args;
				return args;
			},
		},
		automodInactivityExemption: { findMany: async () => [] },
	};
	const client = { db: { prisma }, guilds: { cache: new Map() } };
	const result = await inactivity.runForGuild(client, "g1", { trigger: "auto" });
	assert.equal(result.ok, false);
	assert.equal(result.error, "guild_unavailable");
	assert.ok(update);
	assert.equal(update.data.lastRunStatus, "guild_unavailable");
	assert.ok(update.data.nextScanAt > new Date());
});
