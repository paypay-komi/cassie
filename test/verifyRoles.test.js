const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const { ensureVerifiedRole } = require(path.join(ROOT, "lib", "verifyRoles.js"));

const VERIFIED = "111111111111111111";
const UNVERIFIED = "222222222222222222";

function makeMember({ hasRole = false, addFails = false } = {}) {
	const roles = new Map(hasRole ? [[VERIFIED, { id: VERIFIED }]] : []);
	const calls = { add: [], remove: [] };
	return {
		calls,
		member: {
			roles: {
				cache: roles,
				add: async (id) => {
					if (addFails) throw new Error("Missing Permissions");
					calls.add.push(id);
					roles.set(id, { id });
				},
				remove: async (id) => {
					calls.remove.push(id);
					roles.delete(id);
				},
			},
		},
	};
}

test("does nothing when no verified role is configured", async () => {
	const { member, calls } = makeMember();
	const result = await ensureVerifiedRole(member, {});
	assert.equal(result.ok, true);
	assert.equal(result.added, false);
	assert.deepEqual(calls.add, []);
});

test("does nothing when the member already has the role", async () => {
	const { member, calls } = makeMember({ hasRole: true });
	const result = await ensureVerifiedRole(member, { verifyRoleId: VERIFIED });
	assert.equal(result.ok, true);
	assert.equal(result.added, false);
	assert.deepEqual(calls.add, []);
});

test("adds the role and removes the unverified role", async () => {
	const { member, calls } = makeMember();
	const result = await ensureVerifiedRole(member, {
		verifyRoleId: VERIFIED,
		unverifiedRoleId: UNVERIFIED,
	});
	assert.equal(result.ok, true);
	assert.equal(result.added, true);
	assert.deepEqual(calls.add, [VERIFIED]);
	assert.deepEqual(calls.remove, [UNVERIFIED]);
});

test("reports a role add failure instead of throwing", async () => {
	const { member, calls } = makeMember({ addFails: true });
	const result = await ensureVerifiedRole(member, { verifyRoleId: VERIFIED });
	assert.equal(result.ok, false);
	assert.equal(result.hasRole, false);
	assert.match(result.error, /Permissions/);
	assert.deepEqual(calls.add, []);
});

test("reports when the member is unavailable", async () => {
	const result = await ensureVerifiedRole(null, { verifyRoleId: VERIFIED });
	assert.equal(result.ok, false);
	assert.equal(result.error, "member_unavailable");
});
