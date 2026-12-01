const test = require("node:test");
const assert = require("node:assert/strict");

const globalHash = require("../lib/alt/globalHash");

test("normalizeVersion accepts vN and defaults to v1", () => {
	assert.equal(globalHash.normalizeVersion("V2"), "v2");
	assert.equal(globalHash.normalizeVersion("v10"), "v10");
	assert.equal(globalHash.normalizeVersion("nope"), "v1");
	assert.equal(globalHash.normalizeVersion(""), "v1");
});

test("hashGlobal is deterministic, versioned, and normalizes IP forms", () => {
	process.env.ALTGUARD_GLOBAL_HASH_SECRET_V1 = "test-secret-one";
	process.env.ALTGUARD_GLOBAL_HASH_SECRET_V2 = "test-secret-two";
	process.env.ALTGUARD_GLOBAL_HASH_VERSION = "v2";

	const a = globalHash.hashGlobal("203.0.113.7", "v1");
	const b = globalHash.hashGlobal("::ffff:203.0.113.7", "v1");
	const c = globalHash.hashGlobal("203.0.113.7, 10.0.0.1", "v1");
	assert.equal(a, b);
	assert.equal(a, c);
	assert.match(a, /^[a-f0-9]{64}$/);
	assert.notEqual(a, globalHash.hashGlobal("203.0.113.7", "v2"));
	assert.equal(globalHash.hashGlobal("", "v1"), null);
});

test("hashGlobalAllVersions hashes the same IP under every configured key", () => {
	process.env.ALTGUARD_GLOBAL_HASH_SECRET_V1 = "test-secret-one";
	process.env.ALTGUARD_GLOBAL_HASH_SECRET_V2 = "test-secret-two";
	process.env.ALTGUARD_GLOBAL_HASH_VERSION = "v2";

	const rows = globalHash.hashGlobalAllVersions("198.51.100.9");
	assert.deepEqual(
		rows.map((r) => r.version),
		["v1", "v2"],
	);
	assert.equal(rows[0].hash, globalHash.hashGlobal("198.51.100.9", "v1"));
	assert.equal(rows[1].hash, globalHash.hashGlobal("198.51.100.9", "v2"));
});

test("ensureSecret generates a dedicated secret without persisting in tests", () => {
	delete process.env.ALTGUARD_GLOBAL_HASH_SECRET_V1;
	delete process.env.ALTGUARD_GLOBAL_HASH_SECRET_V2;
	delete process.env.ALTGUARD_GLOBAL_HASH_SECRET;
	delete process.env.ALTGUARD_GLOBAL_HASH_VERSION;

	const result = globalHash.ensureSecret({ persist: false });
	assert.equal(result.created, true);
	assert.equal(result.version, "v1");
	assert.match(process.env.ALTGUARD_GLOBAL_HASH_SECRET_V1, /^[a-f0-9]{64}$/);
	assert.equal(process.env.ALTGUARD_GLOBAL_HASH_VERSION, "v1");
	assert.ok(globalHash.hashGlobal("192.0.2.1"));
});

test("setEnvLine replaces existing keys and appends missing ones", () => {
	const input = "A=1\r\nALTGUARD_GLOBAL_HASH_VERSION=v1\r\nB=2\r\n";
	const replaced = globalHash.setEnvLine(input, "ALTGUARD_GLOBAL_HASH_VERSION", "v2");
	assert.match(replaced, /ALTGUARD_GLOBAL_HASH_VERSION=v2/);
	assert.doesNotMatch(replaced, /ALTGUARD_GLOBAL_HASH_VERSION=v1/);
	assert.match(replaced, /\r\n/);

	const appended = globalHash.setEnvLine("A=1\n", "NEW_KEY", "x");
	assert.match(appended, /NEW_KEY=x/);
});
