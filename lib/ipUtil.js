// AI-assisted: tiny IP helpers (private/bogon detection) used by the IP
// intelligence providers. Pure functions, no I/O.

function normalizeIp(raw) {
	if (!raw || typeof raw !== "string") return "";
	let ip = raw.split(",")[0].trim();
	if (ip.startsWith("[") && ip.includes("]")) ip = ip.slice(1, ip.indexOf("]"));
	ip = ip.replace(/^::ffff:/i, "");
	return ip;
}

function ipv4ToInt(ip) {
	const parts = ip.split(".");
	if (parts.length !== 4) return null;
	let n = 0;
	for (const p of parts) {
		const v = Number(p);
		if (!Number.isInteger(v) || v < 0 || v > 255) return null;
		n = n * 256 + v;
	}
	return n;
}

const V4_RANGES = [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 4],
	["240.0.0.0", 4],
];

function inV4Range(n, base, bits) {
	const b = ipv4ToInt(base);
	if (b === null) return false;
	const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
	return (n & mask) >>> 0 === (b & mask) >>> 0;
}

function isPrivateOrBogon(raw) {
	const ip = normalizeIp(raw);
	if (!ip) return true;

	const v4 = ipv4ToInt(ip);
	if (v4 !== null) {
		return V4_RANGES.some(([base, bits]) => inV4Range(v4, base, bits));
	}

	const lower = ip.toLowerCase();
	if (lower === "::1" || lower === "::") return true;
	if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // fc00::/7
	if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
		return true; // fe80::/10
	}
	if (lower.startsWith("2001:db8")) return true; // documentation
	return false;
}

// Parse a list of lines (plain IPs and IPv4 CIDRs) into an ipset.
function buildIpset(lines) {
	const exact = new Set();
	const exact6 = new Set();
	const cidrs = [];
	for (const rawLine of lines) {
		const line = String(rawLine).trim();
		if (!line || line.startsWith("#")) continue;
		if (line.includes("/")) {
			const [base, bitsStr] = line.split("/");
			const b = ipv4ToInt(base);
			const bits = Number(bitsStr);
			if (b !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
				cidrs.push({ base: b, bits });
			}
			continue;
		}
		if (ipv4ToInt(line) !== null) exact.add(normalizeIp(line));
		else exact6.add(line.toLowerCase());
	}
	return { exact, exact6, cidrs };
}

function ipsetHas(ipset, raw) {
	if (!ipset) return false;
	const ip = normalizeIp(raw);
	if (!ip) return false;
	const v4 = ipv4ToInt(ip);
	if (v4 !== null) {
		if (ipset.exact.has(ip)) return true;
		return ipset.cidrs.some(({ base, bits }) => inV4Range(v4, intToV4(base), bits));
	}
	return ipset.exact6.has(ip.toLowerCase());
}

function intToV4(n) {
	return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
}

module.exports = {
	normalizeIp,
	isPrivateOrBogon,
	ipv4ToInt,
	inV4Range,
	buildIpset,
	ipsetHas,
};
