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
		assert.equal(
			(await ipIntel.providerLocal("8.8.8.8", { asn: false })).classification,
			"unknown",
		);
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
	assert.equal(ipIntel.isFlagged("tor", 10, 90), true);
});

test("classifyAsn flags known VPN and hosting ASNs/orgs", () => {
	const vpn = ipIntel.classifyAsn({ asn: "AS9009", org: "M247 Europe SRL" });
	assert.equal(vpn.classification, "vpn");
	assert.equal(vpn.vpn, true);
	assert.ok(vpn.confidence >= 90);

	const hosting = ipIntel.classifyAsn({
		asn: "AS14061",
		org: "DIGITALOCEAN-ASN",
	});
	assert.equal(hosting.classification, "hosting");
	assert.equal(hosting.hosting, true);
	assert.ok(hosting.confidence >= 65);

	const vpnByWord = ipIntel.classifyAsn({ asn: "AS99999", org: "Acme VPN Services" });
	assert.equal(vpnByWord.classification, "vpn");

	const residential = ipIntel.classifyAsn({ asn: "AS1", org: "Residential ISP" });
	assert.equal(residential.classification, "clean");
	assert.equal(residential.asn, "AS1");
	assert.equal(ipIntel.classifyAsn(null), null);
});

test("lookupAsn parses Team Cymru answers and caches", async () => {
	ipIntel.resetLocalCache();
	let calls = 0;
	const resolver = async (name) => {
		calls++;
		if (name.endsWith(".origin.asn.cymru.com")) {
			return [["15169 | 8.8.8.0/24 | US | arin | 1992-12-01"]];
		}
		if (name === "AS15169.asn.cymru.com") {
			return [["15169 | US | arin | 2000-03-30 | GOOGLE, US"]];
		}
		return [];
	};
	const first = await ipIntel.lookupAsn("8.8.8.8", { resolver });
	assert.equal(first.asn, "AS15169");
	assert.match(first.org, /GOOGLE/);
	await ipIntel.lookupAsn("8.8.8.8", { resolver });
	assert.equal(calls, 2);
});

test("lookupAsn supports IPv6 reverse-nibble queries", async () => {
	let sawOrigin6 = false;
	const resolver = async (name) => {
		if (name.endsWith(".origin6.asn.cymru.com")) {
			sawOrigin6 = true;
			return [["15169 | 2607:f8b0::/32 | US | arin | 2008-05-01"]];
		}
		if (name === "AS15169.asn.cymru.com") {
			return [["15169 | US | arin | 2000-03-30 | GOOGLE, US"]];
		}
		return [];
	};
	const info = await ipIntel.lookupAsn("2607:f8b0:4005:805::200e", { resolver });
	assert.equal(info.asn, "AS15169");
	assert.equal(sawOrigin6, true);
});

test("providerLocal uses ASN enrichment for unknown IPs", async () => {
	const old = process.env.ALTGUARD_LOCAL_DIR;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ag-asn-"));
	try {
		process.env.ALTGUARD_LOCAL_DIR = dir;
		ipIntel.resetLocalCache();
		const out = await ipIntel.providerLocal("51.15.1.2", {
			asnLookup: async () => ({ asn: "AS12876", org: "SCALEWAY S.A.S." }),
		});
		assert.equal(out.classification, "hosting");
		assert.equal(out.source, "asn");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
		if (old === undefined) delete process.env.ALTGUARD_LOCAL_DIR;
		else process.env.ALTGUARD_LOCAL_DIR = old;
		ipIntel.resetLocalCache();
	}
});

test("providerLocal keeps mobile carrier ASN as clean (not unknown)", async () => {
	const old = process.env.ALTGUARD_LOCAL_DIR;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ag-mobile-"));
	try {
		process.env.ALTGUARD_LOCAL_DIR = dir;
		ipIntel.resetLocalCache();
		// Public-looking IP so bogon short-circuit does not skip ASN.
		const out = await ipIntel.providerLocal("174.192.1.1", {
			asnLookup: async () => ({ asn: "AS6167", org: "CELLCO-PART" }),
		});
		assert.equal(out.classification, "clean");
		assert.equal(out.asn, "AS6167");
		assert.equal(ipIntel.evaluate(out, { strict: true }).flagged, false);
		assert.equal(ipIntel.evaluate(out).unknown, undefined);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
		if (old === undefined) delete process.env.ALTGUARD_LOCAL_DIR;
		else process.env.ALTGUARD_LOCAL_DIR = old;
		ipIntel.resetLocalCache();
	}
});

test("evaluate applies strict hosting threshold and unknown handling", () => {
	const hosting = { classification: "hosting", confidence: 68, hosting: true };
	assert.equal(ipIntel.evaluate(hosting, { minConfidence: 70 }).flagged, false);
	assert.equal(
		ipIntel.evaluate(hosting, { minConfidence: 70, strict: true }).flagged,
		true,
	);
	assert.equal(
		ipIntel.evaluate(hosting, { minConfidence: 95, strict: true }).flagged,
		false,
	);
	assert.equal(
		ipIntel.evaluate({ classification: "unknown", confidence: 0 }).unknown,
		true,
	);
	assert.equal(ipIntel.evaluate({ classification: "clean", confidence: 0 }).flagged, false);
});

test("mobile clients ignore hosting-only blocks", () => {
	const hosting = { classification: "hosting", confidence: 68, hosting: true };
	assert.equal(
		ipIntel.evaluate(hosting, { minConfidence: 70, strict: true, mobile: true }).flagged,
		false,
	);
	assert.equal(
		ipIntel.evaluate(hosting, { minConfidence: 70, strict: true, mobile: true }).reason,
		"mobile_hosting_ignored",
	);
	const vpn = { classification: "vpn", confidence: 90, vpn: true };
	assert.equal(
		ipIntel.evaluate(vpn, { minConfidence: 70, strict: true, mobile: true }).flagged,
		true,
	);
});

test("classifyAsn treats mobile carrier ASNs as clean", () => {
	const out = ipIntel.classifyAsn({ asn: "AS21928", org: "T-Mobile USA" });
	assert.equal(out.classification, "clean");
	assert.equal(out.asn, "AS21928");
});

test("classifyAsn treats Cloudflare edge as unknown, not hosting", () => {
	const out = ipIntel.classifyAsn({ asn: "AS13335", org: "CLOUDFLARENET" });
	assert.equal(out.classification, "unknown");
	assert.equal(out.hosting, false);
	assert.equal(out.asn, "AS13335");
	assert.match(out.reason, /asn-edge/);
});

test("isLikelyMobileClient detects phones", () => {
	assert.equal(
		ipIntel.isLikelyMobileClient({
			get: (n) => (n === "sec-ch-ua-mobile" ? "?1" : ""),
		}),
		true,
	);
	assert.equal(
		ipIntel.isLikelyMobileClient({
			get: (n) =>
				n === "user-agent"
					? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"
					: "",
		}),
		true,
	);
	assert.equal(
		ipIntel.isLikelyMobileClient({
			get: (n) =>
				n === "user-agent"
					? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"
					: "",
		}),
		false,
	);
});

test("mergeResults ORs flags and keeps the strongest confidence", () => {
	const merged = ipIntel.mergeResults([
		{ classification: "hosting", hosting: true, confidence: 65, source: "local" },
		{ classification: "vpn", vpn: true, confidence: 92, source: "ipinfo" },
		{ classification: "clean", confidence: 0, source: "proxycheck" },
	]);
	assert.equal(merged.classification, "vpn");
	assert.equal(merged.vpn, true);
	assert.equal(merged.hosting, true);
	assert.equal(merged.confidence, 92);
	assert.equal(merged.source, "local+ipinfo+proxycheck");
});
