// Global (cross-server) IP hashing for alt detection.
//
// The guild-scoped hash in lib/altGuard.js intentionally cannot be compared
// across servers. This module adds a separate, dedicated global hash so
// consented verification can produce cross-server evidence without ever
// storing or logging a raw IP. The global hash lives in its own table and is
// never exposed through public APIs or commands.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { normalizeIp } = require("../altGuard");
const { getLogger } = require("../logger");

const log = getLogger("AltGlobalHash");

const SECRET_PREFIX = "ALTGUARD_GLOBAL_HASH_SECRET_";
const LEGACY_SECRET = "ALTGUARD_GLOBAL_HASH_SECRET";
const VERSION_ENV = "ALTGUARD_GLOBAL_HASH_VERSION";
const VERSION_RE = /^v\d+$/;

function normalizeVersion(value) {
	const v = String(value || "").trim().toLowerCase();
	return VERSION_RE.test(v) ? v : "v1";
}

function versionNumber(version) {
	const n = Number(String(version).replace(/^v/i, ""));
	return Number.isFinite(n) ? n : 0;
}

function envFilePath() {
	return process.env.ALTGUARD_ENV_FILE || path.join(process.cwd(), ".env");
}

// Pure: read configured secrets from process.env. Never generates.
function listSecrets() {
	const found = new Map();
	for (const key of Object.keys(process.env)) {
		if (!key.startsWith(SECRET_PREFIX)) continue;
		const version = normalizeVersion(key.slice(SECRET_PREFIX.length));
		const value = String(process.env[key] || "").trim();
		if (value) found.set(version, value);
	}
	if (!found.size) {
		const legacy = String(process.env[LEGACY_SECRET] || "").trim();
		if (legacy) found.set("v1", legacy);
	}
	return [...found.entries()]
		.map(([version, secret]) => ({ version, secret }))
		.sort((a, b) => versionNumber(a.version) - versionNumber(b.version));
}

function currentVersion() {
	const configured = String(process.env[VERSION_ENV] || "").trim();
	if (VERSION_RE.test(configured.toLowerCase())) return normalizeVersion(configured);
	const secrets = listSecrets();
	return secrets.length ? secrets[secrets.length - 1].version : "v1";
}

function secretFor(version) {
	const want = normalizeVersion(version);
	return listSecrets().find((s) => s.version === want)?.secret || null;
}

/**
 * Compute the global HMAC for one IP under a specific secret version.
 * The raw IP is normalized but never persisted; only the hex digest is stored.
 */
function hashGlobal(rawIp, version = currentVersion()) {
	const ip = normalizeIp(rawIp);
	const v = normalizeVersion(version);
	const secret = secretFor(v);
	if (!ip || !secret) return null;
	return crypto.createHmac("sha256", secret).update(`${v}:${ip}`).digest("hex");
}

// Hash the same IP under every configured key version so a new verification
// can still match records created before a key rotation.
/** Hash one IP under every configured key version so rotation keeps matching. */
function hashGlobalAllVersions(rawIp) {
	const ip = normalizeIp(rawIp);
	if (!ip) return [];
	const out = [];
	for (const { version, secret } of listSecrets()) {
		out.push({
			version,
			hash: crypto.createHmac("sha256", secret).update(`${version}:${ip}`).digest("hex"),
		});
	}
	return out;
}

function setEnvLine(content, key, value) {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content ? content.split(/\r?\n/) : [];
	const re = new RegExp(`^\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=`);
	let replaced = false;
	const next = [];
	for (const line of lines) {
		if (re.test(line)) {
			if (!replaced) {
				next.push(`${key}=${value}`);
				replaced = true;
			}
			continue;
		}
		next.push(line);
	}
	if (!replaced) {
		while (next.length && next[next.length - 1] === "") next.pop();
		next.push(`${key}=${value}`);
	}
	return next.join(eol) + eol;
}

// Generate a dedicated secret on first use and persist it to .env so it
// survives restarts. `persist: false` is used by tests and dry runs.
function ensureSecret({ persist = true } = {}) {
	const existing = listSecrets();
	if (existing.length) {
		const version = currentVersion();
		if (!existing.some((s) => s.version === version)) {
			process.env[VERSION_ENV] = existing[existing.length - 1].version;
		}
		return { created: false, version: process.env[VERSION_ENV] || existing[0].version };
	}

	const secret = crypto.randomBytes(32).toString("hex");
	process.env[`${SECRET_PREFIX}V1`] = secret;
	process.env[VERSION_ENV] = "v1";

	if (persist) {
		try {
			const file = envFilePath();
			let content = "";
			try {
				content = fs.readFileSync(file, "utf8");
			} catch {
				content = "";
			}
			content = setEnvLine(content, `${SECRET_PREFIX}V1`, secret);
			content = setEnvLine(content, VERSION_ENV, "v1");
			fs.writeFileSync(file, content, "utf8");
			log.warn?.(`generated a new global IP hash secret in ${file}`);
		} catch (err) {
			log.warn?.(`could not persist global IP hash secret: ${err.message}`);
		}
	}

	return { created: true, version: "v1" };
}

module.exports = {
	SECRET_PREFIX,
	LEGACY_SECRET,
	VERSION_ENV,
	normalizeVersion,
	envFilePath,
	setEnvLine,
	listSecrets,
	currentVersion,
	secretFor,
	hashGlobal,
	hashGlobalAllVersions,
	ensureSecret,
};
