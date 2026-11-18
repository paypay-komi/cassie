const dns = require("node:dns").promises;
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const { Buffer } = require("node:buffer");

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_LINK_IMAGES = 4;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const ALLOWED_PORTS = new Set(["", "80", "443"]);
const SUPPORTED_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/jpg",
	"image/webp",
	"image/gif",
]);
const IMAGE_EXTENSION = /\.(png|jpe?g|webp|gif)$/i;
const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[),.;!?\]}]+$/;

function isPrivateIPv4(address) {
	const parts = address.split(".").map(Number);
	if (
		parts.length !== 4 ||
		parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
	) {
		return true;
	}

	const value =
		((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
	const inRange = (mask, network) => ((value & mask) >>> 0) === network;
	return (
		inRange(0xff000000, 0x00000000) ||
		inRange(0xff000000, 0x0a000000) ||
		inRange(0xff000000, 0x7f000000) ||
		inRange(0xffff0000, 0xa9fe0000) ||
		inRange(0xfff00000, 0xac100000) ||
		inRange(0xffff0000, 0xc0a80000) ||
		inRange(0xffc00000, 0x64400000) ||
		inRange(0xffffff00, 0xc0000000) ||
		inRange(0xffffff00, 0xc0000200) ||
		inRange(0xfffe0000, 0xc6120000) ||
		inRange(0xffffff00, 0xc6336400) ||
		inRange(0xffffff00, 0xcb007100) ||
		inRange(0xf0000000, 0xe0000000) ||
		inRange(0xf0000000, 0xf0000000) ||
		value === 0xffffffff
	);
}

function isPrivateIPv6(address) {
	const value = address.toLowerCase();
	if (value === "::" || value === "::1") return true;
	if (/^f[cd][0-9a-f]{2}:/.test(value)) return true;
	if (/^fe[89ab][0-9a-f]:/.test(value)) return true;
	if (/^ff[0-9a-f]{2}:/.test(value)) return true;
	if (value.startsWith("2001:db8:")) return true;
	if (value.startsWith("::ffff:")) return isPrivateIPv4(value.slice(7));
	return false;
}

function isPrivateAddress(address) {
	const family = net.isIP(address);
	if (family === 4) return isPrivateIPv4(address);
	if (family === 6) return isPrivateIPv6(address);
	return true;
}

function isBlockedHostname(hostname) {
	const value = hostname.toLowerCase().replace(/\.$/, "");
	return (
		value === "localhost" ||
		value.endsWith(".localhost") ||
		value.endsWith(".local") ||
		value.endsWith(".internal") ||
		value.endsWith(".lan") ||
		value.endsWith(".home") ||
		value.endsWith(".onion")
	);
}

function normalizeUrl(value) {
	try {
		const url = new URL(String(value).trim().replace(TRAILING_PUNCTUATION, ""));
		if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;
		url.hash = "";
		return url;
	} catch {
		return null;
	}
}

function displayName(url) {
	const raw = url.pathname.split("/").filter(Boolean).pop() || "";
	let file = raw;
	try {
		file = decodeURIComponent(raw);
	} catch {
		file = raw;
	}
	file = file.slice(0, 60);
	return file ? `${url.hostname}/${file}` : url.hostname;
}

function extractImageUrls(message) {
	const found = [];
	const seen = new Set();
	const add = (value) => {
		const url = value instanceof URL ? value : normalizeUrl(value);
		if (!url || seen.has(url.href)) return;
		seen.add(url.href);
		found.push({ url: url.href, name: displayName(url) });
	};

	for (const embed of message?.embeds || []) {
		add(embed?.image?.url);
		add(embed?.thumbnail?.url);
		add(embed?.video?.thumbnail?.url);
	}
	for (const match of String(message?.content || "").matchAll(URL_RE)) {
		add(match[0]);
	}

	return found.slice(0, MAX_LINK_IMAGES);
}

async function resolveSafeAddress(hostname) {
	const bare = hostname.replace(/^\[|\]$/g, "");
	const family = net.isIP(bare);
	if (family) {
		if (isPrivateAddress(bare)) {
			throw new Error("Private network addresses are not allowed");
		}
		return { address: bare, family };
	}
	if (isBlockedHostname(bare)) {
		throw new Error("Local hostnames are not allowed");
	}

	const records = await dns.lookup(bare, { all: true, verbatim: true });
	if (!records.length) throw new Error("Hostname did not resolve");
	for (const record of records) {
		if (isPrivateAddress(record.address)) {
			throw new Error("Hostname resolves to a private address");
		}
	}
	return records.find((record) => record.family === 4) || records[0];
}

async function assertSafeUrl(value) {
	const url = value instanceof URL ? value : new URL(value);
	if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
		throw new Error("Unsupported URL protocol");
	}
	if (url.username || url.password) {
		throw new Error("URLs with credentials are not allowed");
	}
	if (!ALLOWED_PORTS.has(url.port)) {
		throw new Error("URL port is not allowed");
	}
	const resolved = await resolveSafeAddress(url.hostname);
	return { url, ...resolved };
}

function requestOnce(target, redirects) {
	const { url, address, family } = target;
	const transport = url.protocol === "https:" ? https : http;
	const hostname = url.hostname.replace(/^\[|\]$/g, "");

	return new Promise((resolve, reject) => {
		const request = transport.request(
			{
				protocol: url.protocol,
				hostname,
				port: url.port || undefined,
				path: `${url.pathname}${url.search}`,
				method: "GET",
				headers: {
					"User-Agent": "GoreDetector/1.0",
					Accept: "image/png,image/jpeg,image/webp,image/gif,image/*;q=0.8",
					"Accept-Encoding": "identity",
				},
				lookup: (host, options, callback) => {
					if (options?.all) {
						callback(null, [{ address, family }]);
						return;
					}
					callback(null, address, family);
				},
				timeout: FETCH_TIMEOUT_MS,
			},
			(response) => {
				const status = response.statusCode || 0;
				if ([301, 302, 303, 307, 308].includes(status)) {
					response.resume();
					if (redirects >= MAX_REDIRECTS) {
						reject(new Error("Too many redirects"));
						return;
					}
					const location = response.headers.location;
					if (!location) {
						reject(new Error("Redirect did not include a location"));
						return;
					}
					let next;
					try {
						next = new URL(location, url);
					} catch {
						reject(new Error("Invalid redirect location"));
						return;
					}
					fetchImageBuffer(next, redirects + 1).then(resolve, reject);
					return;
				}

				if (status !== 200 && status !== 206) {
					response.resume();
					reject(new Error(`Image download failed (HTTP ${status})`));
					return;
				}

				const type = String(response.headers["content-type"] || "")
					.split(";")[0]
					.trim()
					.toLowerCase();
				if (type && !SUPPORTED_TYPES.has(type)) {
					response.resume();
					reject(new Error(`Unsupported content type ${type}`));
					return;
				}
				if (!type && !IMAGE_EXTENSION.test(url.pathname)) {
					response.resume();
					reject(new Error("Response is not an image"));
					return;
				}

				const length = Number(response.headers["content-length"]);
				if (Number.isFinite(length) && length > MAX_IMAGE_BYTES) {
					response.resume();
					reject(new Error("Image is too large"));
					return;
				}

				const chunks = [];
				let total = 0;
				response.on("data", (chunk) => {
					total += chunk.length;
					if (total > MAX_IMAGE_BYTES) {
						response.destroy();
						reject(new Error("Image is too large"));
						return;
					}
					chunks.push(chunk);
				});
				response.on("end", () => resolve(Buffer.concat(chunks)));
				response.on("error", reject);
			},
		);

		request.on("timeout", () => {
			request.destroy(new Error("Image download timed out"));
		});
		request.on("error", reject);
		request.end();
	});
}

async function fetchImageBuffer(value, redirects = 0) {
	const target = await assertSafeUrl(value);
	return requestOnce(target, redirects);
}

module.exports = {
	FETCH_TIMEOUT_MS,
	IMAGE_EXTENSION,
	MAX_IMAGE_BYTES,
	MAX_LINK_IMAGES,
	MAX_REDIRECTS,
	SUPPORTED_TYPES,
	assertSafeUrl,
	displayName,
	extractImageUrls,
	fetchImageBuffer,
	isBlockedHostname,
	isPrivateAddress,
	isPrivateIPv4,
	isPrivateIPv6,
	normalizeUrl,
	resolveSafeAddress,
};
