// AI-assisted: pluggable IP-intelligence providers for VPN/proxy/Tor/hosting
// classification. Default is "local" (offline, no keys): it matches against
// free public datasets (Tor exit list + public VPN/datacenter IP lists) that
// are downloaded automatically. Hosted providers are opt-in. Results are
// cached by a guild-scoped hash — the raw IP is never persisted here.
const fs = require("fs");
const os = require("os");
const path = require("path");
const axios = require("axios");
const { getLogger } = require("./logger");
const { isPrivateOrBogon, buildIpset, ipsetHas } = require("./ipUtil");

const log = getLogger("IpIntel");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const LOCAL_REFRESH_MS = 6 * 60 * 60 * 1000;

// ---- free local datasets ----
function localDir() {
	if (process.env.ALTGUARD_LOCAL_DIR) return process.env.ALTGUARD_LOCAL_DIR;
	if (process.platform === "win32" && fs.existsSync("L:\\")) {
		return "L:\\cassie-altguard-feeds";
	}
	return path.join(process.cwd(), "data", "altguard-feeds");
}

const FEEDS = [
	{
		name: "tor",
		url: () =>
			process.env.TOR_EXIT_LIST_URL ||
			"https://check.torproject.org/torbulkexitlist",
	},
	{
		name: "vpn",
		url: () =>
			process.env.ALTGUARD_VPN_LIST_URL ||
			"https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv4.txt",
	},
	{
		name: "datacenter",
		url: () =>
			process.env.ALTGUARD_DC_LIST_URL ||
			"https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt",
	},
];

const localState = { at: 0, tor: null, vpn: null, hosting: null };

function resetLocalCache() {
	localState.at = 0;
	localState.tor = null;
	localState.vpn = null;
	localState.hosting = null;
}

function readLines(file) {
	try {
		if (file && fs.existsSync(file)) {
			return fs.readFileSync(file, "utf8").split(/\r?\n/);
		}
	} catch (err) {
		log.warn?.(`could not read ${file}: ${err.message}`);
	}
	return [];
}

function loadLocalLists({ fresh = false } = {}) {
	if (!fresh && localState.tor && Date.now() - localState.at < LOCAL_REFRESH_MS) {
		return localState;
	}
	const dir = localDir();
	const torLines = readLines(path.join(dir, "tor.txt"));
	if (process.env.TOR_EXIT_LIST_PATH) {
		torLines.push(...readLines(process.env.TOR_EXIT_LIST_PATH));
	}
	localState.tor = buildIpset(torLines);
	localState.vpn = buildIpset(readLines(path.join(dir, "vpn.txt")));
	localState.hosting = buildIpset(readLines(path.join(dir, "datacenter.txt")));
	localState.at = Date.now();
	return localState;
}

// Download the free datasets into the local dir. Safe to call repeatedly.
async function refreshFeeds(http = axios) {
	const dir = localDir();
	try {
		fs.mkdirSync(dir, { recursive: true });
	} catch (err) {
		log.warn?.(`could not create ${dir}: ${err.message}`);
	}
	const out = {};
	for (const feed of FEEDS) {
		try {
			const res = await http.get(feed.url(), {
				timeout: 30_000,
				responseType: "text",
				transformResponse: [(d) => d],
				headers: { Accept: "text/plain" },
			});
			const text = typeof res.data === "string" ? res.data : String(res.data || "");
			const count = text.split(/\r?\n/).filter((l) => l.trim()).length;
			fs.writeFileSync(path.join(dir, `${feed.name}.txt`), text);
			out[feed.name] = count;
		} catch (err) {
			log.warn?.(`feed ${feed.name} failed: ${err.message}`);
			out[feed.name] = -1;
		}
	}
	resetLocalCache();
	return out;
}

function result(partial) {
	return {
		classification: "unknown",
		vpn: false,
		proxy: false,
		tor: false,
		hosting: false,
		confidence: 0,
		source: "none",
		...partial,
	};
}

function classifyFlags({ vpn, proxy, tor, hosting }) {
	if (tor) return "tor";
	if (vpn) return "vpn";
	if (proxy) return "proxy";
	if (hosting) return "hosting";
	return "clean";
}

async function providerLocal(ip) {
	if (isPrivateOrBogon(ip)) {
		return result({ classification: "clean", source: "local", confidence: 0 });
	}
	const lists = loadLocalLists();
	if (ipsetHas(lists.tor, ip)) {
		return result({ classification: "tor", tor: true, confidence: 95, source: "local" });
	}
	if (ipsetHas(lists.vpn, ip)) {
		return result({ classification: "vpn", vpn: true, confidence: 80, source: "local" });
	}
	if (ipsetHas(lists.hosting, ip)) {
		return result({
			classification: "hosting",
			hosting: true,
			confidence: 60,
			source: "local",
		});
	}
	return result({ classification: "unknown", source: "local", confidence: 0 });
}

async function compute(provider, ip) {
	if (provider === "local") return providerLocal(ip);
	return result({ source: "none" });
}

async function lookup({ prisma, guildId, ip, ipHash, provider = "none" }) {
	if (!provider || provider === "none") return result({ source: "none" });

	if (prisma && ipHash) {
		try {
			const hit = await prisma.ipLookupCache.findUnique({
				where: { guildId_ipHash_provider: { guildId, ipHash, provider } },
			});
			if (hit && new Date(hit.expiresAt).getTime() > Date.now()) {
				return {
					classification: hit.result.classification || "unknown",
					vpn: hit.vpn,
					proxy: hit.proxy,
					tor: hit.tor,
					hosting: hit.hosting,
					confidence: hit.confidence,
					source: hit.provider,
				};
			}
		} catch {
			// cache miss is fine
		}
	}

	let out;
	try {
		out = await compute(provider, ip);
	} catch (err) {
		log.warn?.(`provider ${provider} failed: ${err.message}`);
		out = result({ source: provider, classification: "unknown" });
	}

	if (prisma && ipHash) {
		const expiresAt = new Date(Date.now() + CACHE_TTL_MS);
		try {
			await prisma.ipLookupCache.upsert({
				where: { guildId_ipHash_provider: { guildId, ipHash, provider } },
				create: {
					guildId,
					ipHash,
					provider,
					result: out,
					vpn: out.vpn,
					proxy: out.proxy,
					tor: out.tor,
					hosting: out.hosting,
					confidence: out.confidence,
					expiresAt,
				},
				update: {
					result: out,
					vpn: out.vpn,
					proxy: out.proxy,
					tor: out.tor,
					hosting: out.hosting,
					confidence: out.confidence,
					expiresAt,
				},
			});
		} catch (err) {
			log.warn?.(`could not cache lookup: ${err.message}`);
		}
	}

	return out;
}

function isFlagged(classification, confidence, minConfidence = 0) {
	if (!classification || classification === "unknown" || classification === "clean") {
		return false;
	}
	return confidence >= minConfidence;
}

module.exports = {
	lookup,
	isFlagged,
	result,
	classifyFlags,
	providerLocal,
	refreshFeeds,
	loadLocalLists,
	resetLocalCache,
	localDir,
	FEEDS,
	CACHE_TTL_MS,
};
