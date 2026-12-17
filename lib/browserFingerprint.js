/**
 * Privacy-first browser / device fingerprinting for verification.
 * Client sends digests only; we HMAC again with guild/global secrets so
 * raw UA, canvas bitmaps, and visitor IDs are never stored for alt matching.
 */
const crypto = require("crypto");

const DEVICE_HASH_VERSION = "v1";
const MAX_DIGEST_LEN = 128;
const MAX_STR = 96;

function hashSecret() {
	return (
		process.env.ALTGUARD_HASH_SECRET ||
		process.env.SESSION_SECRET ||
		"cassie-altguard-dev-secret"
	);
}

function globalDeviceSecret() {
	return (
		process.env.ALTGUARD_GLOBAL_DEVICE_SECRET ||
		process.env.ALTGUARD_GLOBAL_HASH_SECRET ||
		process.env.ALTGUARD_HASH_SECRET ||
		process.env.SESSION_SECRET ||
		"cassie-altguard-global-device-dev"
	);
}

function clean(value, max = MAX_STR) {
	if (value === undefined || value === null) return "";
	return String(value).trim().slice(0, max);
}

function cleanDigest(value) {
	const s = clean(value, MAX_DIGEST_LEN).toLowerCase();
	// Accept hex or short opaque tokens from the page.
	if (!s || !/^[a-z0-9_-]+$/i.test(s)) return "";
	return s;
}

/**
 * Normalize an untrusted client fingerprint payload into stable components.
 * Missing pieces are empty strings so hashes stay comparable across browsers
 * that omit a signal (WebGL blocked, etc.).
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

	return {
		visitorId: cleanDigest(body.visitorId),
		canvas: cleanDigest(body.canvas),
		webgl: cleanDigest(body.webgl),
		audio: cleanDigest(body.audio),
		fonts: cleanDigest(body.fonts),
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
	};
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

function hmac(secret, material) {
	return crypto.createHmac("sha256", secret).update(material).digest("hex");
}

/** Strong device composite: visitor cookie + canvas/webgl/audio/hardware. */
function buildDeviceMaterial(signals) {
	return [
		"device",
		DEVICE_HASH_VERSION,
		signals.visitorId,
		signals.canvas,
		signals.webgl,
		signals.audio,
		signals.fonts,
		signals.hardware,
		signals.touch,
	].join("|");
}

/** Mid-strength browser identity: family + platform + client hints. */
function buildBrowserMaterial(signals) {
	return [
		"browser",
		DEVICE_HASH_VERSION,
		signals.uaFamily,
		signals.platform,
		signals.uaMobile,
		signals.uaBrands,
	].join("|");
}

/** Weak environment corroboration: locale / display buckets. */
function buildSoftMaterial(signals) {
	return [
		"soft",
		DEVICE_HASH_VERSION,
		signals.timezone,
		signals.languages,
		signals.screen,
		signals.colorDepth,
		signals.pixelRatio,
	].join("|");
}

function hasUsefulDeviceSignal(signals) {
	return Boolean(
		signals.visitorId ||
			signals.canvas ||
			signals.webgl ||
			signals.audio ||
			signals.fonts ||
			signals.hardware,
	);
}

function hashGuildDevice(guildId, signals) {
	if (!guildId || !hasUsefulDeviceSignal(signals)) return null;
	return hmac(hashSecret(), `${guildId}:${buildDeviceMaterial(signals)}`);
}

function hashGuildBrowser(guildId, signals) {
	if (!guildId || (!signals.uaFamily && !signals.platform && !signals.uaBrands)) {
		return null;
	}
	return hmac(hashSecret(), `${guildId}:${buildBrowserMaterial(signals)}`);
}

function hashGuildSoft(guildId, signals) {
	if (!guildId || (!signals.timezone && !signals.languages && !signals.screen)) {
		return null;
	}
	return hmac(hashSecret(), `${guildId}:soft:${buildSoftMaterial(signals)}`);
}

function hashGlobalDevice(signals) {
	if (!hasUsefulDeviceSignal(signals)) return null;
	return hmac(
		globalDeviceSecret(),
		`${DEVICE_HASH_VERSION}:${buildDeviceMaterial(signals)}`,
	);
}

/**
 * Build all hashes for one verification attempt. Returns null hashes when
 * the client sent nothing useful (still allows IP-only verify).
 */
function hashAll(guildId, rawFp, req) {
	const signals = normalizeClientSignals(rawFp, req);
	return {
		signals,
		hashVersion: DEVICE_HASH_VERSION,
		deviceHash: hashGuildDevice(guildId, signals),
		browserHash: hashGuildBrowser(guildId, signals),
		softHash: hashGuildSoft(guildId, signals),
		globalDeviceHash: hashGlobalDevice(signals),
	};
}

module.exports = {
	DEVICE_HASH_VERSION,
	normalizeClientSignals,
	deriveUaFamily,
	hashGuildDevice,
	hashGuildBrowser,
	hashGuildSoft,
	hashGlobalDevice,
	hashAll,
	hasUsefulDeviceSignal,
};
