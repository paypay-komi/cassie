// AI-assisted: pluggable IP-intelligence providers for VPN/proxy/Tor/hosting
// classification. Default is "local" (offline, no keys): it matches against
// free public datasets (Tor exit list + public VPN/datacenter IP lists) and,
// optionally, live ASN lookups via Team Cymru's free DNS service. Hosted
// providers are opt-in. Results are cached by a guild-scoped hash — the raw IP
// is never persisted here.
const fs = require("fs");
const path = require("path");
const dns = require("dns");
const axios = require("axios");
const { getLogger } = require("./logger");
const {
	isPrivateOrBogon,
	buildIpset,
	ipsetHas,
	normalizeIp,
	ipv4ToInt,
} = require("./ipUtil");

const log = getLogger("IpIntel");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const LOCAL_REFRESH_MS = 6 * 60 * 60 * 1000;
const ASN_TTL_MS = 6 * 60 * 60 * 1000;
const ASN_TIMEOUT_MS = 1500;

// Known VPN / privacy-provider autonomous systems. This is a best-effort list
// of ASNs commonly used by commercial VPNs and proxies; keyword matching on
// the AS name below catches most of the rest.
const VPN_ASNS = new Set([
	"AS9009", // M247 (used by many VPN brands)
	"AS212238", // Datacamp Limited (NordVPN)
	"AS136787", // PacketHub S.A. (NordVPN)
	"AS206092", // ExpressVPN
	"AS36263", // ExpressVPN / VPN infrastructure
	"AS198605", // AVAST / HMA
	"AS3223", // Voxility (privacy/VPN resellers)
	"AS49981", // WorldStream (privacy/VPN resellers)
	"AS61317", // Zenlayer / CDN77 (VPN infrastructure)
	"AS62240", // Clouvider (VPN infrastructure)
]);

// Known hosting / datacenter ASNs. Any IP announced by one of these is almost
// never a residential user, so it is a strong "not a normal home connection"
// signal even when the exact IP is not in a downloaded list.
const HOSTING_ASNS = new Set([
	"AS14061", // DigitalOcean
	"AS16509", // Amazon (AWS)
	"AS14618", // Amazon (AWS)
	"AS15169", // Google
	"AS396982", // Google Cloud
	"AS8075", // Microsoft (Azure)
	"AS16276", // OVH
	"AS24940", // Hetzner
	"AS63949", // Akamai / Linode
	"AS20473", // Vultr / Choopa
	// AS13335 Cloudflare removed — edge IPs are not the visitor's network
	"AS31898", // Oracle Cloud
	"AS51167", // Contabo
	"AS47583", // Hostinger
	"AS60781", // LeaseWeb
	"AS9002", // RETN
	"AS49505", // Selectel
	"AS197068", // QRATOR
	"AS29182", // ISPsystem
	"AS9123", // Timeweb
	"AS210644", // Aeza
	"AS202425", // IP Volume
	"AS49981", // WorldStream
	"AS62240", // Clouvider
	"AS200373", // PQ Hosting
	"AS397423", // Tier.Net
	"AS36352", // ColoCrossing
	"AS46844", // Sharktech
	"AS30083", // Hostway / ServerHub
	"AS54290", // Hostwinds
	"AS22612", // Namecheap Hosting
	"AS46606", // Unified Layer / Bluehost
	"AS26347", // DreamHost
	"AS32244", // Liquid Web
	"AS33070", // Rackspace
	"AS29802", // Hivelocity
	"AS19318", // Interserver
	"AS35916", // Multacom
	"AS40676", // Psychz Networks
	// AS174 Cogent removed — major transit, false-positives real users
	"AS12876", // Scaleway
	"AS210403", // AEZA / hosting
]);

// Mobile / wireless carriers — never treat these ASNs as hosting/VPN by ASN alone.
const MOBILE_CARRIER_ASNS = new Set([
	"AS21928", // T-Mobile USA
	"AS6167", // Cellco / Verizon Wireless
	"AS22394", // Cellco Partnership
	"AS7018", // AT&T Services
	"AS20057", // AT&T Mobility
	"AS10507", // Sprint
	"AS11855", // Verizon Business / wireless adjacency
	"AS11427", // Charter Spectrum mobile
	"AS20115", // Charter
	"AS7922", // Comcast (often phone wifi / Xfinity Mobile)
	"AS22773", // Cox
	"AS5650", // Frontier
	"AS12322", // Free SAS
	"AS15557", // SFR
	"AS3215", // Orange
	"AS5410", // Bouygues
	"AS6805", // Telefonica Germany
	"AS3209", // Vodafone Germany
	"AS5607", // Sky UK
	"AS12576", // EE / Orange UK
	"AS25135", // Vodafone UK
	"AS2856", // BT
	"AS5089", // Virgin Media
	"AS4764", // Aussie Broadband / mobile adjacency
	"AS1221", // Telstra
	"AS4804", // Microplex / Optus
]);

const VPN_KEYWORDS = [
	"vpn",
	"virtual private network",
	"proxy",
	"proxies",
	"tor network",
	"tor exit",
	"tor relay",
	"torservers",
	"exit node",
	"m247",
	"datacamp",
	"packethub",
	"tefincom",
	"nordvpn",
	"nord security",
	"expressvpn",
	"express vpn",
	"surfshark",
	"cyberghost",
	"private internet access",
	"windscribe",
	"ipvanish",
	"purevpn",
	"hide.me",
	"mullvad",
	"proton ag",
	"protonvpn",
	"ovpn",
	"vyprvpn",
	"torguard",
	"airvpn",
	"perfect privacy",
	"ivacy",
	"hotspot shield",
	"zenmate",
	"hola networks",
	"hola vpn",
	"privacy first",
];

const HOSTING_KEYWORDS = [
	"digitalocean",
	"digital ocean",
	"amazon",
	"amazonaws",
	"google cloud",
	"microsoft",
	"azure",
	"ovh",
	"hetzner",
	"linode",
	"akamai",
	"vultr",
	"choopa",
	"constant company",
	"contabo",
	"hostinger",
	"oracle",
	// "cloudflare" removed — CF edge IPs are not visitor hosting
	"psychz",
	"leaseweb",
	"datacenter",
	"data center",
	"colocation",
	"colo",
	"hosting",
	"vps",
	"dedicated server",
	"ip volume",
	"clouvider",
	"worldstream",
	"selectel",
	"qrator",
	"timeweb",
	"aeza",
	"ispsystem",
	"hostkey",
	"limestone",
	"cyrusone",
	"hivelocity",
	"rackspace",
	"liquid web",
	"nexcess",
	"quadranet",
	"fdcservers",
	"sharktech",
	"colocrossing",
	// Avoid bare "cloud"/"server(s)" — those false-positive real ISPs and phones.
	"scaleway",
	"ikoula",
	"online sas",
];

/**
 * True when the verify request looks like a phone / tablet browser.
 * Used to avoid blocking cellular CGNAT ranges that free hosting lists mis-tag.
 */
function isLikelyMobileClient(req) {
	if (!req) return false;
	const chMobile = String(req.get?.("sec-ch-ua-mobile") || "").trim();
	if (chMobile === "?1") return true;
	const ua = String(req.get?.("user-agent") || "");
	if (!ua) return false;
	return /Mobile|Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini|Windows Phone/i.test(
		ua,
	);
}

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
	{
		name: "proxy",
		url: () => process.env.ALTGUARD_PROXY_LIST_URL || "",
	},
];

const localState = {
	at: 0,
	tor: null,
	vpn: null,
	proxy: null,
	hosting: null,
};

function resetLocalCache() {
	localState.at = 0;
	localState.tor = null;
	localState.vpn = null;
	localState.proxy = null;
	localState.hosting = null;
	asnCache.clear();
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
	const proxyLines = readLines(path.join(dir, "proxy.txt"));
	if (process.env.ALTGUARD_PROXY_LIST_PATH) {
		proxyLines.push(...readLines(process.env.ALTGUARD_PROXY_LIST_PATH));
	}
	localState.tor = buildIpset(torLines);
	localState.vpn = buildIpset(readLines(path.join(dir, "vpn.txt")));
	localState.proxy = buildIpset(proxyLines);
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
		const url = feed.url();
		if (!url) {
			out[feed.name] = 0;
			continue;
		}
		try {
			const res = await http.get(url, {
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
		reason: null,
		asn: null,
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

// ---- ASN enrichment (Team Cymru DNS, free, no key) ----
const asnCache = new Map();

function flattenTxt(answers) {
	if (!Array.isArray(answers)) return [];
	return answers.map((row) => (Array.isArray(row) ? row.join("") : String(row || "")));
}

function withTimeout(promise, ms) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Error("asn lookup timed out")), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function expandIpv6(ip) {
	const addr = String(ip || "")
		.split("%")[0]
		.toLowerCase();
	if (!addr.includes(":")) return null;
	let groups;
	if (addr.includes("::")) {
		const [head, tail] = addr.split("::");
		const headParts = head ? head.split(":") : [];
		const tailParts = tail ? tail.split(":") : [];
		const missing = 8 - headParts.length - tailParts.length;
		if (missing < 0) return null;
		groups = [...headParts, ...Array(missing).fill("0"), ...tailParts];
	} else {
		groups = addr.split(":");
	}
	if (groups.length !== 8) return null;
	let hex = "";
	for (const g of groups) {
		if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
		hex += g.padStart(4, "0");
	}
	return hex;
}

async function lookupAsn(ip, { resolver } = {}) {
	const ipn = normalizeIp(ip);
	if (!ipn || isPrivateOrBogon(ipn)) return null;

	const now = Date.now();
	const cached = asnCache.get(ipn);
	if (cached && now - cached.at < ASN_TTL_MS) return cached.value;

	let value = null;
	try {
		const resolve = resolver || dns.promises.resolveTxt;
		let reverse;
		if (ipv4ToInt(ipn) !== null) {
			reverse = `${ipn.split(".").reverse().join(".")}.origin.asn.cymru.com`;
		} else {
			const hex = expandIpv6(ipn);
			if (!hex) return null;
			reverse = `${hex.split("").reverse().join(".")}.origin6.asn.cymru.com`;
		}
		const origin = flattenTxt(await withTimeout(resolve(reverse), ASN_TIMEOUT_MS))[0];
		if (origin) {
			const parts = origin.split("|").map((s) => s.trim());
			const asnNumber = (parts[0] || "").split(/\s+/)[0];
			if (asnNumber) {
				let org = "";
				try {
					const asnLine = flattenTxt(
						await withTimeout(resolve(`AS${asnNumber}.asn.cymru.com`), ASN_TIMEOUT_MS),
					)[0];
					const asnParts = (asnLine || "").split("|").map((s) => s.trim());
					org = asnParts[asnParts.length - 1] || "";
				} catch {
					org = "";
				}
				value = {
					asn: `AS${asnNumber}`,
					asnNumber,
					prefix: parts[1] || "",
					country: parts[2] || "",
					registry: parts[3] || "",
					org,
					source: "team-cymru",
				};
			}
		}
	} catch {
		value = null;
	}

	asnCache.set(ipn, { at: now, value });
	return value;
}

function escapeRegex(text) {
	return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeyword(text, keyword) {
	if (!text || !keyword) return false;
	const kw = String(keyword).toLowerCase();
	const hay = String(text).toLowerCase();
	if (kw.length <= 4) {
		const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}([^a-z0-9]|$)`, "i");
		return re.test(hay);
	}
	return hay.includes(kw);
}

function containsAny(text, keywords) {
	return keywords.some((kw) => matchesKeyword(text, kw));
}

function classifyAsn(info) {
	if (!info) return null;
	const org = String(info.org || "");
	const asn = String(info.asn || "").toUpperCase();

	// Cloudflare / CDN edge — never treat as the visitor's VPN/hosting.
	if (asn === "AS13335" || /\bcloudflare\b/i.test(org)) {
		return result({
			classification: "unknown",
			confidence: 0,
			source: "asn",
			reason: asn ? `asn-edge:${asn}` : null,
			asn,
		});
	}

	// Known mobile carriers first — never mark them hosting/VPN from ASN alone.
	if (MOBILE_CARRIER_ASNS.has(asn) || /\b(mobile|wireless|cellular|lte|gsm)\b/i.test(org)) {
		return result({
			classification: "clean",
			confidence: 15,
			source: "asn",
			reason: asn ? `asn-mobile:${asn}` : null,
			asn,
		});
	}

	if (VPN_ASNS.has(asn) || containsAny(org, VPN_KEYWORDS)) {
		return result({
			classification: "vpn",
			vpn: true,
			confidence: 90,
			source: "asn",
			reason: `asn:${org || asn}`,
			asn,
		});
	}
	if (HOSTING_ASNS.has(asn) || containsAny(org, HOSTING_KEYWORDS)) {
		return result({
			classification: "hosting",
			hosting: true,
			confidence: 68,
			source: "asn",
			reason: `asn:${org || asn}`,
			asn,
		});
	}
	// Residential / unknown ASN — still return the ASN id for hashed evidence.
	return result({
		classification: "clean",
		confidence: 20,
		source: "asn",
		reason: asn ? `asn:${asn}` : null,
		asn,
	});
}

// ---- providers ----
async function providerLocal(ip, deps = {}) {
	if (isPrivateOrBogon(ip)) {
		return result({ classification: "clean", source: "local", confidence: 0 });
	}
	const lists = loadLocalLists();
	if (ipsetHas(lists.tor, ip)) {
		return result({
			classification: "tor",
			tor: true,
			confidence: 98,
			source: "local",
			reason: "tor-list",
		});
	}
	if (ipsetHas(lists.vpn, ip)) {
		return result({
			classification: "vpn",
			vpn: true,
			confidence: 88,
			source: "local",
			reason: "vpn-list",
		});
	}
	if (lists.proxy && ipsetHas(lists.proxy, ip)) {
		return result({
			classification: "proxy",
			proxy: true,
			confidence: 82,
			source: "local",
			reason: "proxy-list",
		});
	}
	if (ipsetHas(lists.hosting, ip)) {
		return result({
			classification: "hosting",
			hosting: true,
			confidence: 65,
			source: "local",
			reason: "hosting-list",
		});
	}

	const asnEnabled =
		deps.asn !== false &&
		String(process.env.ALTGUARD_ASN_LOOKUP || "true") !== "false";
	if (asnEnabled) {
		let info = null;
		try {
			info = await (deps.asnLookup ? deps.asnLookup(ip) : lookupAsn(ip));
		} catch {
			info = null;
		}
		const asnResult = classifyAsn(info);
		if (asnResult) {
			// List matches above already returned; ASN path can upgrade unknown→vpn/hosting/clean.
			if (asnResult.classification !== "clean") return asnResult;
			return result({
				classification: "unknown",
				source: "local",
				confidence: 0,
				asn: asnResult.asn || null,
			});
		}
	}

	return result({ classification: "unknown", source: "local", confidence: 0 });
}

async function providerIpinfo(ip, deps = {}) {
	const token = process.env.IPINFO_TOKEN;
	if (!token) throw new Error("IPINFO_TOKEN not configured");
	const http = deps.http || axios;
	const res = await http.get(`https://ipinfo.io/${encodeURIComponent(ip)}/json`, {
		params: { token },
		timeout: 8000,
	});
	const d = res.data || {};
	const privacy = d.privacy || {};
	const org = String(d.org || d.asn?.name || "");
	const hosting = Boolean(privacy.hosting) || containsAny(org, HOSTING_KEYWORDS);
	const vpn = Boolean(privacy.vpn) || containsAny(org, VPN_KEYWORDS);
	const proxy = Boolean(privacy.proxy);
	const tor = Boolean(privacy.tor);
	const confidence = Math.max(tor ? 96 : 0, vpn ? 92 : 0, proxy ? 86 : 0, hosting ? 70 : 0);
	return result({
		classification: classifyFlags({ vpn, proxy, tor, hosting }),
		vpn,
		proxy,
		tor,
		hosting,
		confidence,
		source: "ipinfo",
		reason: org || null,
	});
}

async function providerProxycheck(ip, deps = {}) {
	const key = process.env.PROXYCHECK_KEY;
	if (!key) throw new Error("PROXYCHECK_KEY not configured");
	const http = deps.http || axios;
	const res = await http.get(`https://proxycheck.io/v2/${encodeURIComponent(ip)}`, {
		params: { key, vpn: 1, asn: 1, risk: 1 },
		timeout: 8000,
	});
	const d = res.data || {};
	const row =
		d[ip] ||
		Object.values(d).find((v) => v && typeof v === "object" && v.proxy !== undefined) ||
		{};
	const proxy = String(row.proxy || "").toLowerCase() === "yes";
	const type = String(row.type || "").toLowerCase();
	const provider = String(row.provider || "");
	const vpn = proxy && (type.includes("vpn") || containsAny(provider, VPN_KEYWORDS));
	const tor = proxy && type.includes("tor");
	const hosting = (proxy && type.includes("hosting")) || containsAny(provider, HOSTING_KEYWORDS);
	const risk = Number(row.risk) || 0;
	const confidence = Math.max(risk, proxy ? 80 : 0, vpn ? 90 : 0, tor ? 96 : 0);
	return result({
		classification: classifyFlags({ vpn, proxy, tor, hosting }),
		vpn,
		proxy,
		tor,
		hosting,
		confidence,
		source: "proxycheck",
		reason: provider || row.type || null,
	});
}

async function providerIpqualityscore(ip, deps = {}) {
	const key = process.env.IPQUALITYSCORE_KEY;
	if (!key) throw new Error("IPQUALITYSCORE_KEY not configured");
	const http = deps.http || axios;
	const res = await http.get(
		`https://ipqualityscore.com/api/json/ip/${encodeURIComponent(key)}/${encodeURIComponent(ip)}`,
		{ params: { strictness: 1 }, timeout: 8000 },
	);
	const d = res.data || {};
	const org = `${d.organization || ""} ${d.isp || ""}`.trim();
	const vpn = Boolean(d.vpn || d.active_vpn);
	const tor = Boolean(d.tor || d.active_tor);
	const proxy = Boolean(d.proxy);
	const hosting = Boolean(d.hosting) || containsAny(org, HOSTING_KEYWORDS);
	const risk = Number(d.fraud_score) || 0;
	const confidence = Math.max(risk, vpn ? 92 : 0, tor ? 96 : 0, proxy ? 86 : 0, hosting ? 70 : 0);
	return result({
		classification: classifyFlags({ vpn, proxy, tor, hosting }),
		vpn,
		proxy,
		tor,
		hosting,
		confidence,
		source: "ipqualityscore",
		reason: org || null,
	});
}

// ip-api.com: free tier is HTTP-only and has no SLA. Opt-in because it sends
// the raw IP to a third party over plaintext.
async function providerIpapi(ip, deps = {}) {
	if (String(process.env.ALTGUARD_ENABLE_IPAPI || "") !== "true") {
		throw new Error("ip-api provider disabled");
	}
	const http = deps.http || axios;
	const res = await http.get(`http://ip-api.com/json/${encodeURIComponent(ip)}`, {
		params: {
			fields:
				"status,message,proxy,hosting,mobile,isp,org,as,asname,countryCode",
		},
		timeout: 8000,
	});
	const d = res.data || {};
	if (d.status === "fail") throw new Error(d.message || "ip-api lookup failed");
	const org = `${d.org || ""} ${d.isp || ""} ${d.asname || ""}`.trim();
	const proxy = Boolean(d.proxy);
	const hosting = Boolean(d.hosting) || containsAny(org, HOSTING_KEYWORDS);
	const vpn = Boolean(d.proxy) && containsAny(org, VPN_KEYWORDS);
	const confidence = Math.max(proxy ? 82 : 0, vpn ? 90 : 0, hosting ? 70 : 0);
	return result({
		classification: classifyFlags({ vpn, proxy, tor: false, hosting }),
		vpn,
		proxy,
		tor: false,
		hosting,
		confidence,
		source: "ipapi",
		reason: org || null,
	});
}

const HOSTED_PROVIDERS = {
	ipinfo: providerIpinfo,
	proxycheck: providerProxycheck,
	ipqualityscore: providerIpqualityscore,
	ipapi: providerIpapi,
};

function isProviderConfigured(provider) {
	switch (provider) {
		case "local":
			return true;
		case "ipinfo":
			return Boolean(process.env.IPINFO_TOKEN);
		case "proxycheck":
			return Boolean(process.env.PROXYCHECK_KEY);
		case "ipqualityscore":
			return Boolean(process.env.IPQUALITYSCORE_KEY);
		case "ipapi":
			return String(process.env.ALTGUARD_ENABLE_IPAPI || "") === "true";
		case "auto":
		case "consensus":
			return true;
		default:
			return false;
	}
}

function mergeResults(results) {
	const list = (results || []).filter(Boolean);
	if (!list.length) return result({ source: "none" });
	const flags = { vpn: false, proxy: false, tor: false, hosting: false };
	let confidence = 0;
	let sawClean = false;
	const reasons = [];
	for (const r of list) {
		flags.vpn = flags.vpn || Boolean(r.vpn);
		flags.proxy = flags.proxy || Boolean(r.proxy);
		flags.tor = flags.tor || Boolean(r.tor);
		flags.hosting = flags.hosting || Boolean(r.hosting);
		confidence = Math.max(confidence, Number(r.confidence) || 0);
		if (r.reason) reasons.push(`${r.source || "?"}:${r.reason}`);
		if (r.classification === "clean") sawClean = true;
	}
	const classified = classifyFlags(flags);
	const classification = classified === "clean" ? (sawClean ? "clean" : "unknown") : classified;
	const source = [...new Set(list.map((r) => r.source).filter(Boolean))].join("+") || "none";
	return result({
		...flags,
		classification,
		confidence,
		source,
		reason: reasons.join("; ") || null,
	});
}

async function compute(provider, ip, deps = {}) {
	if (provider === "local") return providerLocal(ip, deps);
	if (provider === "auto" || provider === "consensus") {
		const tasks = [providerLocal(ip, deps)];
		for (const name of Object.keys(HOSTED_PROVIDERS)) {
			if (!isProviderConfigured(name)) continue;
			tasks.push(compute(name, ip, deps).catch(() => null));
		}
		return mergeResults(await Promise.all(tasks));
	}
	const fn = HOSTED_PROVIDERS[provider];
	if (fn) return fn(ip, deps);
	return result({ source: "none" });
}

async function lookup({
	prisma,
	guildId,
	ip,
	ipHash,
	provider = "none",
	deps = {},
}) {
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
					reason: hit.result.reason || null,
					asn: hit.result.asn || null,
				};
			}
		} catch {
			// cache miss is fine
		}
	}

	let out;
	try {
		out = await compute(provider, ip, deps);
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

// Decide whether a classification should block verification. `strict` treats
// datacenter/hosting connections as violations too, which is what catches
// rotating VPNs whose exit IPs are not on any public VPN list yet.
//
// `mobile: true` skips hosting-only blocks — cellular CGNAT / carrier ranges
// are constantly mis-tagged in free hosting lists and must not lock phones out.
function evaluate(
	classification,
	{ minConfidence = 0, strict = false, mobile = false } = {},
) {
	if (!classification) return { flagged: false, reason: "none" };
	const c = classification.classification;
	const conf = Number(classification.confidence) || 0;
	if (c === "unknown") {
		return { flagged: false, reason: "unknown", unknown: true, confidence: conf };
	}
	if (c === "clean") return { flagged: false, reason: "clean", confidence: conf };
	if (c === "tor") {
		return { flagged: true, reason: "tor", confidence: conf, threshold: 0 };
	}
	// Phones: only block clear VPN/proxy/Tor — never hosting-only false positives.
	if (mobile && c === "hosting" && !classification.vpn && !classification.proxy) {
		return {
			flagged: false,
			reason: "mobile_hosting_ignored",
			confidence: conf,
			threshold: Number(minConfidence),
		};
	}
	const threshold =
		c === "hosting" && strict
			? Math.max(0, Number(minConfidence) - 20)
			: Number(minConfidence);
	return {
		flagged: conf >= threshold,
		reason: c,
		confidence: conf,
		threshold,
	};
}

function isFlagged(classification, confidence, minConfidence = 0, opts = {}) {
	return evaluate({ classification, confidence }, { minConfidence, ...opts }).flagged;
}

module.exports = {
	MOBILE_CARRIER_ASNS,
	isLikelyMobileClient,
	lookup,
	isFlagged,
	evaluate,
	result,
	classifyFlags,
	classifyAsn,
	mergeResults,
	lookupAsn,
	providerLocal,
	providerIpinfo,
	providerProxycheck,
	providerIpqualityscore,
	providerIpapi,
	isProviderConfigured,
	refreshFeeds,
	loadLocalLists,
	resetLocalCache,
	localDir,
	FEEDS,
	VPN_ASNS,
	HOSTING_ASNS,
	VPN_KEYWORDS,
	HOSTING_KEYWORDS,
	CACHE_TTL_MS,
};
