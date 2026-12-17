const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const fp = require(path.join(ROOT, "lib", "browserFingerprint.js"));

test("hashAll returns nulls when client sends nothing useful", () => {
	const out = fp.hashAll("guild1", {}, null);
	assert.equal(out.deviceHash, null);
	assert.equal(out.globalDeviceHash, null);
});

test("same device digests produce stable guild and global hashes", () => {
	const payload = {
		visitorId: "abc-123",
		canvas: "deadbeef",
		webgl: "cafebabe",
		audio: "112233",
		hardware: "8:8:0",
		timezone: "America/New_York",
		languages: "en-US",
		screen: "1900x1000",
		platform: "Windows",
		uaBrands: '"Chromium";v="120"',
		uaMobile: "?0",
		behavior: "behave1",
		webgpu: "gpu1",
		webrtc: "rtc1",
	};
	const a = fp.hashAll("guild1", payload, null);
	const b = fp.hashAll("guild1", payload, null);
	assert.ok(a.deviceHash);
	assert.equal(a.deviceHash, b.deviceHash);
	assert.equal(a.globalDeviceHash, b.globalDeviceHash);
	assert.ok(a.browserHash);
	assert.ok(a.softHash);
	assert.ok(a.behaviorHash);
});

test("guild device hashes are not comparable across guilds", () => {
	const payload = {
		visitorId: "abc-123",
		canvas: "deadbeef",
		webgl: "cafebabe",
		audio: "112233",
		hardware: "8:8:0",
	};
	const a = fp.hashAll("guild1", payload, null);
	const b = fp.hashAll("guild2", payload, null);
	assert.notEqual(a.deviceHash, b.deviceHash);
	assert.equal(a.globalDeviceHash, b.globalDeviceHash);
});

test("ASN and TLS hashes are keyed and optional", () => {
	const req = {
		get(name) {
			if (name === "x-ja4") return "t13d1516h2_8daaf6152771_b6f405a00624";
			return "";
		},
		headers: {},
	};
	const out = fp.hashAll("guild1", { visitorId: "v1", canvas: "c1" }, req, {
		asn: "AS15169",
	});
	assert.ok(out.tlsHash);
	assert.ok(out.asnHash);
	assert.notEqual(out.tlsHash, out.asnHash);
});

test("deriveUaFamily maps common browsers", () => {
	assert.equal(fp.deriveUaFamily("Mozilla/5.0 Chrome/120", ""), "chrome");
	assert.equal(fp.deriveUaFamily("Mozilla/5.0 Firefox/121", ""), "firefox");
	assert.equal(fp.deriveUaFamily("Mozilla/5.0 Safari/17", ""), "safari");
});
