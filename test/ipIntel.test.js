// IP intelligence: provider parsing, local Tor list, caching, classification.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const ipIntel = require(path.join(ROOT, "lib", "ipIntel.js"));
const ipUtil = require(path.join(ROOT, "lib", "ipUtil.js"));

test("isPrivateOrBogon detects private and documentation ranges", () => {
	assert.equal(ipUtil.isPrivateOrBogon("10.1.2.3"), true);
	assert.equal(ipUtil.isPrivateOrBogon("192.168.0.5"), true);
	assert.equal(ipUtil.isPrivateOrBogon("172.16.5.5"), true);
	assert.equal(ipUtil.isPrivateOrBogon("::1"), true);
	assert.equal(ipUtil.isPrivateOrBogon("203.0.113.9"), true);
	assert.equal(ipUtil.isPrivateOrBogon("8.8.8.8"), false);
});

test("buildIpset/ipsetHas match exact IPs and CIDRs", () => {
	const set = ipUtil.buildIpset(["1.2.3.4", "45.0.0.0/8", "# c", ""]);
	assert.equal(ipUtil.ipsetHas(set, "1.2.3.4"), true);
	assert.equal(ipUtil.ipsetHas(set, "45.9.9.9"), true);
	assert.equal(ipUtil.ipsetHas(set, "46.0.0.1"), false);
});

test("classifyFlags prioritises tor > vpn > proxy > hosting", () => {
	assert.equal(ipIntel.classifyFlags({ tor: true, vpn: true }), "tor");
	assert.equal(ipIntel.classifyFlags({ vpn: true, proxy: true }), "vpn");
	assert.equal(ipIntel.classifyFlags({ proxy: true }), "proxy");
	assert.equal(ipIntel.classifyFlags({ hosting: true }), "hosting");
	assert.equal(ipIntel.classifyFlags({}), "clean");
});

test("local provider uses downloaded datasets and clears private IPs", async () => {
	const old = process.env.ALTGUARD_LOCAL_DIR;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ag-"));
	fs.writeFileSync(path.join(dir, "tor.txt"), "185.220.101.1\n# c\n");
	fs.writeFileSync(path.join(dir, "vpn.txt"), "45.0.0.0/8\n");
	fs.writeFileSync(path.join(dir, "datacenter.txt"), "3.5.140.1\n");
	try {
		process.env.ALTGUARD_LOCAL_DIR = dir;
		ipIntel.resetLocalCache();

		assert.equal((await ipIntel.providerLocal("10.0.0.1")).classification, "clean");
		assert.equal((await ipIntel.providerLocal("185.220.101.1")).classification, "tor");
		assert.equal((await ipIntel.providerLocal("45.1.2.3")).classification, "vpn");
		assert.equal((await ipIntel.providerLocal("3.5.140.1")).classification, "hosting");
		assert.equal((await ipIntel.providerLocal("8.8.8.8")).classification, "unknown");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
		if (old === undefined) delete process.env.ALTGUARD_LOCAL_DIR;
		else process.env.ALTGUARD_LOCAL_DIR = old;
		ipIntel.resetLocalCache();
	}
});

test("refreshFeeds writes datasets that become matchable", async () => {
	const old = process.env.ALTGUARD_LOCAL_DIR;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ag-feeds-"));
	try {
		process.env.ALTGUARD_LOCAL_DIR = dir;
		ipIntel.resetLocalCache();
		const http = {
			get: async (url) => ({
				data: url.includes("torproject") ? "1.2.3.4\n" : "45.0.0.0/8\n",
			}),
		};
		const out = await ipIntel.refreshFeeds(http);
		assert.equal(out.tor, 1);
		assert.equal(out.vpn, 1);
		assert.ok(fs.existsSync(path.join(dir, "tor.txt")));
		assert.equal((await ipIntel.providerLocal("1.2.3.4")).classification, "tor");
		assert.equal((await ipIntel.providerLocal("45.2.3.4")).classification, "vpn");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
		if (old === undefined) delete process.env.ALTGUARD_LOCAL_DIR;
		else process.env.ALTGUARD_LOCAL_DIR = old;
		ipIntel.resetLocalCache();
	}
});

test("none provider returns unknown without any lookup", async () => {
	const out = await ipIntel.lookup({ guildId: "g", ip: "1.2.3.4", ipHash: "h", provider: "none" });
	assert.equal(out.classification, "unknown");
	assert.equal(out.source, "none");
});

test("lookup uses the cache when present and skips computation", async () => {
	let upserted = null;
	const prisma = {
		ipLookupCache: {
			findUnique: async () => ({
				classification: "vpn",
				result: { classification: "vpn" },
				vpn: true,
				proxy: false,
				tor: false,
				hosting: false,
				confidence: 80,
				provider: "local",
				expiresAt: new Date(Date.now() + 60_000),
			}),
			upsert: async (a) => {
				upserted = a;
			},
		},
	};
	const out = await ipIntel.lookup({ prisma, guildId: "g", ip: "1.2.3.4", ipHash: "h", provider: "local" });
	assert.equal(out.classification, "vpn");
	assert.equal(upserted, null);
});

test("lookup misses the cache, computes locally, and stores the result", async () => {
	const old = process.env.ALTGUARD_LOCAL_DIR;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ag-lookup-"));
	fs.writeFileSync(path.join(dir, "tor.txt"), "1.2.3.4\n");
	let upserted = null;
	const prisma = {
		ipLookupCache: {
			findUnique: async () => null,
			upsert: async (a) => {
				upserted = a;
			},
		},
	};
	try {
		process.env.ALTGUARD_LOCAL_DIR = dir;
		ipIntel.resetLocalCache();
		const out = await ipIntel.lookup({ prisma, guildId: "g", ip: "1.2.3.4", ipHash: "h", provider: "local" });
		assert.equal(out.classification, "tor");
		assert.ok(upserted);
		assert.equal(upserted.create.ipHash, "h");
		assert.equal(upserted.create.tor, true);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
		if (old === undefined) delete process.env.ALTGUARD_LOCAL_DIR;
		else process.env.ALTGUARD_LOCAL_DIR = old;
		ipIntel.resetLocalCache();
	}
});

test("isFlagged ignores unknown/clean and respects the minimum", () => {
	assert.equal(ipIntel.isFlagged("unknown", 99), false);
	assert.equal(ipIntel.isFlagged("clean", 99), false);
	assert.equal(ipIntel.isFlagged("vpn", 50, 70), false);
	assert.equal(ipIntel.isFlagged("vpn", 80, 70), true);
});
