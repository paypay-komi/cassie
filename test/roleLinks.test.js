const test = require("node:test");
const assert = require("node:assert/strict");
const { syncMemberRoleLinks } = require("../lib/roleLinks");

function mockMember(roleIds = [], { id = "u1", bot = false } = {}) {
	const roles = new Set(roleIds);
	return {
		id,
		user: { bot },
		_roles: roles,
		roles: {
			cache: {
				has: (roleId) => roles.has(roleId),
				get size() {
					return roles.size;
				},
				keys: () => roles.keys(),
			},
			async add(roleId) {
				roles.add(roleId);
			},
			async remove(roleId) {
				roles.delete(roleId);
			},
		},
	};
}

function mockGuild(roles, myPosition = 5) {
	const cache = new Map(roles.map((role) => [role.id, role]));
	return {
		id: "g1",
		roles: {
			cache,
			async fetch(id) {
				return cache.get(id) || null;
			},
		},
		members: {
			me: {
				roles: {
					highest: {
						comparePositionTo: (role) =>
							myPosition > role.position ? 1 : -1,
					},
				},
			},
		},
	};
}

const link = {
	id: "l1",
	name: "Staff Team",
	targetRoleId: "target",
	sourceRoleIds: ["staff", "other"],
	enabled: true,
};

test("role link grants the target when a source role is present", async () => {
	const guild = mockGuild([
		{ id: "staff", position: 1, managed: false },
		{ id: "other", position: 1, managed: false },
		{ id: "target", position: 2, managed: false },
	]);
	const member = mockMember(["staff"]);

	await syncMemberRoleLinks(guild, member, { links: [link] });

	assert.equal(member._roles.has("target"), true);
});

test("role link removes the target when no source role remains", async () => {
	const guild = mockGuild([
		{ id: "staff", position: 1, managed: false },
		{ id: "other", position: 1, managed: false },
		{ id: "target", position: 2, managed: false },
	]);
	const member = mockMember(["target"]);

	await syncMemberRoleLinks(guild, member, { links: [link] });

	assert.equal(member._roles.has("target"), false);
});

test("role link does not change roles when the bot cannot manage the target", async () => {
	const guild = mockGuild(
		[
			{ id: "staff", position: 1, managed: false },
			{ id: "target", position: 10, managed: false },
		],
		2,
	);
	const member = mockMember(["staff"]);

	await syncMemberRoleLinks(guild, member, { links: [link] });

	assert.equal(member._roles.has("target"), false);
});

test("role link ignores bots", async () => {
	const guild = mockGuild([
		{ id: "staff", position: 1, managed: false },
		{ id: "target", position: 2, managed: false },
	]);
	const member = mockMember(["staff"], { bot: true });

	await syncMemberRoleLinks(guild, member, { links: [link] });

	assert.equal(member._roles.has("target"), false);
});