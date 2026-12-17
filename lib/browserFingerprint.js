/**
 * Privacy-first browser / device fingerprinting for verification.
 * Client sends digests only; we HMAC again with versioned secrets so raw UA,
 * canvas bitmaps, visitor IDs, TLS JA fingerprints, and ASN strings are never
 * stored for alt matching.
 */
const crypto = require("crypto");

const VERSION_RE = /^v\d+$/;
const MAX_DIGEST_LEN = 128;
const MAX_STR = 96;
const COOKIE_NAME = "cassie_did";
const TLS_HEADER_CANDIDATES = [
	"x-ja4",
	"x-ja3",
	"cf-ja4",
	"cf-ja3",
	"x-tls-fingerprint",
	"x-client-tls-fingerprint",
];

function normalizeVersion(value) {
	const v = String(value || "").trim().toLowerCase();
	return VERSION_RE.test(v) ? v : "v1";
}

function versionNumber(version) {
	const n = Number(String(version).replace(/^v/i, ""));
	return Number.isFinite(n) ? n : 0;
}

function listDeviceSecrets() {
	const prefix = "ALTGUARD_DEVICE_HASH_SECRET_";
	const found = new Map();
	for (const key of Object.keys(process.env)) {
		if (!key.startsWith(prefix)) continue;
		const version = normalizeVersion(key.slice(prefix.length));
		const value = String(process.env[key] || "").trim();
		if (value) found.set(version, value);
	}
	if (!found.size) {
		const legacy = String(
			process.env.ALTGUARD_DEVICE_HASH_SECRET ||
				process.env.ALTGUARD_HASH_SECRET ||
				process.env.SESSION_SECRET ||
				"cassie-altguard-dev-secret",
		).trim();
		if (legacy) found.set("v1", legacy);
	}
	return [...found.entries()]
		.map(([version, secret]) => ({ version, secret }))
		.sort((a, b) => versionNumber(a.version) - versionNumber(b.version));
}

function currentHashVersion() {
	const configured = String(process.env.ALTGUARD_DEVICE_HASH_VERSION || "").trim();
	if (VERSION_RE.test(configured.toLowerCase())) return normalizeVersion(configured);
	const secrets = listDeviceSecrets();
	return secrets.length ? secrets[secrets.length - 1].version : "v1";
}

function secretFor(version) {
	const want = normalizeVersion(version);
	return listDeviceSecrets().find((s) => s.version === want)?.secret || null;
}

function hashSecret(version = currentHashVersion()) {
	return (
		secretFor(version) ||
		process.env.ALTGUARD_HASH_SECRET ||
		process.env.SESSION_SECRET ||
		"cassie-altguard-dev-secret"
	);
}

function globalDeviceSecret(version = currentHashVersion()) {
	const prefix = "ALTGUARD_GLOBAL_DEVICE_SECRET_";
	const keyed = String(process.env[`${prefix}${version.toUpperCase()}`] || "").trim();
	if (keyed) return keyed;
	return (
		process.env.ALTGUARD_GLOBAL_DEVICE_SECRET ||
		process.env.ALTGUARD_GLOBAL_HASH_SECRET ||
		hashSecret(version)
	);
}

function clean(value, max = MAX_STR) {
	if (value === undefined || value === null) return "";
	return String(value).trim().slice(0, max);
}

function cleanDigest(value) {
	const s = clean(value, MAX_DIGEST_LEN).toLowerCase();
	if (!s || !/^[a-z0-9_.:-]+$/i.test(s)) return "";
	return s;
}

function deriveUaFamily(ua, brands) {
	const source = `${brands} ${ua}`.toLowerCase();
	if (/edg\//.test(source) || /microsoft edge/.test(source)) return "edge";
	if (/opr\/|opera/.test(source)) return "opera";
	if (/firefox|fxios/.test(source)) return "firefox";
	if (/chrome|crios|chromium/.test(source)) return "chrome";
	if (/safari/.test(source) && !/chrome|chromium|crios/.test(source)) {
		return "safari";
	}
	return "other";
}

function readTlsFingerprint(req) {
	if (!req?.get) return "";
	for (const name of TLS_HEADER_CANDIDATES) {
		const value = clean(req.get(name), 256);
		if (value) return value;
	}
	return "";
}

function readDeviceCookie(req) {
	const header = String(req?.headers?.cookie || "");
	if (!header) return "";
	const parts = header.split(/;\s*/);
	for (const part of parts) {
		const eq = part.indexOf("=");
		if (eq <= 0) continue;
		const name = part.slice(0, eq).trim();
		if (name !== COOKIE_NAME) continue;
		return cleanDigest(decodeURIComponent(part.slice(eq + 1)));
	}
	return "";
}

function mintDeviceCookieValue() {
	return crypto.randomBytes(24).toString("hex");
}

function deviceCookieHeader(value, { maxAgeSec = 365 * 24 * 60 * 60 } = {}) {
	const secure =
		String(process.env.BASE_URL || "").startsWith("https") ||
		process.env.NODE_ENV === "production";
	const parts = [
		`${COOKIE_NAME}=${encodeURIComponent(value)}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Lax",
		`Max-Age=${maxAgeSec}`,
	];
	if (secure) parts.push("Secure");
	return parts.join("; ");
}

/**
 * Normalize an untrusted client fingerprint payload into stable components.
 */
function normalizeClientSignals(raw = {}, req = null) {
	const body = raw && typeof raw === "object" ? raw : {};
	const hints = {
		brands: clean(req?.get?.("sec-ch-ua") || body.uaBrands, 256),
		mobile: clean(req?.get?.("sec-ch-ua-mobile") || body.uaMobile, 8),
		platform: clean(
			req?.get?.("sec-ch-ua-platform") || body.platform || body.uaPlatform,
			64,
		),
	};
	const ua = clean(req?.get?.("user-agent") || body.ua, 256);
	const cookieId = readDeviceCookie(req) || cleanDigest(body.visitorId);

	return {
		visitorId: cookieId,
		canvas: cleanDigest(body.canvas),
		webgl: cleanDigest(body.webgl),
		audio: cleanDigest(body.audio),
		fonts: cleanDigest(body.fonts),
		webgpu: cleanDigest(body.webgpu),
		webrtc: cleanDigest(body.webrtc),
		behavior: cleanDigest(body.behavior),
		hardware: clean(body.hardware, 64),
		timezone: clean(body.timezone, 64),
		languages: clean(body.languages, 96),
		screen: clean(body.screen, 48),
		colorDepth: clean(body.colorDepth, 8),
		pixelRatio: clean(body.pixelRatio, 16),
		touch: clean(body.touch, 8),
		platform: hints.platform || clean(body.platform, 64),
		uaBrands: hints.brands,
		uaMobile: hints.mobile,
		uaFamily: deriveUaFamily(ua, hints.brands),
		tlsRaw: readTlsFingerprint(req),
	};
}

function hmac(secret, material) {
	return crypto.createHmac("sha256", secret).update(material).digest("hex");
}

function buildDeviceMaterial(signals, version) {
	return [
		"device",
		version,
		signals.visitorId,
		signals.canvas,
		signals.webgl,
		signals.audio,
		signals.fonts,
		signals.webgpu,
		signals.webrtc,
		signals.hardware,
		signals.touch,
	].join("|");
}

function buildBrowserMaterial(signals, version) {
	return [
		"browser",
		version,
		signals.uaFamily,
		signals.platform,
		signals.uaMobile,
		signals.uaBrands,
	].join("|");
}

function buildSoftMaterial(signals, version) {
	return [
		"soft",
		version,
		signals.timezone,
		signals.languages,
		signals.screen,
		signals.colorDepth,
		signals.pixelRatio,
	].join("|");
}

function buildBehaviorMaterial(signals, version) {
	return ["behavior", version, signals.behavior].join("|");
}

function hasUsefulDeviceSignal(signals) {
	return Boolean(
		signals.visitorId ||
			signals.canvas ||
			signals.webgl ||
			signals.audio ||
			signals.fonts ||
			signals.webgpu ||
			signals.webrtc ||
			signals.hardware,
	);
}

function hashGuild(guildId, material, version) {
	if (!guildId || !material) return null;
	return hmac(hashSecret(version), `${guildId}:${material}`);
}

function hashGuildDevice(guildId, signals, version = currentHashVersion()) {
	if (!guildId || !hasUsefulDeviceSignal(signals)) return null;
	return hashGuild(guildId, buildDeviceMaterial(signals, version), version);
}

function hashGuildBrowser(guildId, signals, version = currentHashVersion()) {
	if (!guildId || (!signals.uaFamily && !signals.platform && !signals.uaBrands)) {
		return null;
	}
	return hashGuild(guildId, buildBrowserMaterial(signals, version), version);
}

function hashGuildSoft(guildId, signals, version = currentHashVersion()) {
	if (!guildId || (!signals.timezone && !signals.languages && !signals.screen)) {
		return null;
	}
	return hashGuild(guildId, `soft:${buildSoftMaterial(signals, version)}`, version);
}

function hashGuildBehavior(guildId, signals, version = currentHashVersion()) {
	if (!guildId || !signals.behavior) return null;
	return hashGuild(guildId, buildBehaviorMaterial(signals, version), version);
}

function hashGuildTls(guildId, signals, version = currentHashVersion()) {
	if (!guildId || !signals.tlsRaw) return null;
	return hashGuild(guildId, `tls:${version}:${signals.tlsRaw}`, version);
}

function hashGuildAsn(guildId, asn, version = currentHashVersion()) {
	const tag = clean(asn, 32).toUpperCase();
	if (!guildId || !tag) return null;
	return hashGuild(guildId, `asn:${version}:${tag}`, version);
}

function hashGlobalDevice(signals, version = currentHashVersion()) {
	if (!hasUsefulDeviceSignal(signals)) return null;
	return hmac(
		globalDeviceSecret(version),
		`${version}:${buildDeviceMaterial(signals, version)}`,
	);
}

function hashUaFamily(signals, version = currentHashVersion()) {
	if (!signals.uaFamily && !signals.platform) return null;
	return hmac(
		hashSecret(version),
		`ua:${version}:${signals.uaFamily}|${signals.platform}|${signals.uaMobile}`,
	);
}

/**
 * Build all hashes for one verification attempt under the current secret version.
 */
function hashAll(guildId, rawFp, req, { asn = null } = {}) {
	const version = currentHashVersion();
	const signals = normalizeClientSignals(rawFp, req);
	return {
		signals,
		hashVersion: version,
		deviceHash: hashGuildDevice(guildId, signals, version),
		browserHash: hashGuildBrowser(guildId, signals, version),
		softHash: hashGuildSoft(guildId, signals, version),
		behaviorHash: hashGuildBehavior(guildId, signals, version),
		tlsHash: hashGuildTls(guildId, signals, version),
		asnHash: hashGuildAsn(guildId, asn, version),
		uaHash: hashUaFamily(signals, version),
		globalDeviceHash: hashGlobalDevice(signals, version),
		cookieId: signals.visitorId || null,
	};
}

/** Device digests under every configured secret version (rotation-safe match). */
function hashDeviceAllVersions(guildId, signals) {
	const out = [];
	for (const { version } of listDeviceSecrets()) {
		const hash = hashGuildDevice(guildId, signals, version);
		if (hash) out.push({ version, hash });
	}
	return out;
}

module.exports = {
	COOKIE_NAME,
	TLS_HEADER_CANDIDATES,
	currentHashVersion,
	listDeviceSecrets,
	normalizeClientSignals,
	deriveUaFamily,
	readTlsFingerprint,
	readDeviceCookie,
	mintDeviceCookieValue,
	deviceCookieHeader,
	hashGuildDevice,
	hashGuildBrowser,
	hashGuildSoft,
	hashGuildBehavior,
	hashGuildTls,
	hashGuildAsn,
	hashGlobalDevice,
	hashUaFamily,
	hashAll,
	hashDeviceAllVersions,
	hasUsefulDeviceSignal,
};
