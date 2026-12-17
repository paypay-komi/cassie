/**
 * Short-lived verify-session binding: ties a verification POST to the same
 * browser that opened the link (HttpOnly cookie + TLS/UA hashes + nonce).
 */
const crypto = require("crypto");
const browserFingerprint = require("./browserFingerprint");

const BIND_TTL_MS = 30 * 60 * 1000;

function mintNonce() {
	return crypto.randomBytes(16).toString("hex");
}

/**
 * Create a bind row when the member opens /api/verify-context.
 * Sets/keeps the HttpOnly device cookie via Set-Cookie on the response.
 */
async function createBind(prisma, res, { guildId, userId, req, ipHash = null }) {
	if (!prisma?.verifyBind) return null;
	let cookieId = browserFingerprint.readDeviceCookie(req);
	if (!cookieId) {
		cookieId = browserFingerprint.mintDeviceCookieValue();
		res.setHeader("Set-Cookie", browserFingerprint.deviceCookieHeader(cookieId));
	}

	const signals = browserFingerprint.normalizeClientSignals({}, req);
	signals.visitorId = cookieId;
	const version = browserFingerprint.currentHashVersion();
	const tlsHash = browserFingerprint.hashGuildTls(guildId, signals, version);
	const uaHash = browserFingerprint.hashUaFamily(signals, version);
	const cookieHash = crypto
		.createHmac(
			"sha256",
			process.env.ALTGUARD_HASH_SECRET ||
				process.env.SESSION_SECRET ||
				"cassie-altguard-dev-secret",
		)
		.update(`cookie:${guildId}:${cookieId}`)
		.digest("hex");

	const expiresAt = new Date(Date.now() + BIND_TTL_MS);
	const row = await prisma.verifyBind.create({
		data: {
			guildId,
			userId,
			nonce: mintNonce(),
			cookieHash,
			tlsHash,
			uaHash,
			ipHash,
			expiresAt,
		},
	});
	return {
		bindId: row.id,
		nonce: row.nonce,
		expiresAt: row.expiresAt,
	};
}

/**
 * Consume a bind on successful verify. Returns { ok, error, softMismatch }.
 * Soft mismatches (TLS/UA changed) do not block verify but are returned for scoring.
 */
async function consumeBind(
	prisma,
	{ bindId, nonce, guildId, userId, req, ipHash = null },
) {
	if (!prisma?.verifyBind) return { ok: true, skipped: true };
	if (!bindId || !nonce) {
		return { ok: false, error: "missing verification session — reload the page" };
	}

	const row = await prisma.verifyBind.findUnique({ where: { id: String(bindId) } });
	if (!row || row.guildId !== guildId || row.userId !== userId) {
		return { ok: false, error: "verification session invalid — reload the page" };
	}
	if (row.usedAt) {
		return { ok: false, error: "verification session already used — get a fresh link" };
	}
	if (new Date(row.expiresAt).getTime() < Date.now()) {
		return { ok: false, error: "verification session expired — reload the page" };
	}
	if (row.nonce !== String(nonce)) {
		return { ok: false, error: "verification session mismatch — reload the page" };
	}

	const cookieId = browserFingerprint.readDeviceCookie(req);
	const soft = { tlsChanged: false, uaChanged: false, cookieMissing: false, ipChanged: false };

	if (!cookieId) soft.cookieMissing = true;
	else {
		const cookieHash = crypto
			.createHmac(
				"sha256",
				process.env.ALTGUARD_HASH_SECRET ||
					process.env.SESSION_SECRET ||
					"cassie-altguard-dev-secret",
			)
			.update(`cookie:${guildId}:${cookieId}`)
			.digest("hex");
		if (row.cookieHash && cookieHash !== row.cookieHash) {
			return { ok: false, error: "browser session changed — reload and try again" };
		}
	}

	const signals = browserFingerprint.normalizeClientSignals({}, req);
	const version = browserFingerprint.currentHashVersion();
	const tlsHash = browserFingerprint.hashGuildTls(guildId, signals, version);
	const uaHash = browserFingerprint.hashUaFamily(signals, version);
	if (row.tlsHash && tlsHash && row.tlsHash !== tlsHash) soft.tlsChanged = true;
	if (row.uaHash && uaHash && row.uaHash !== uaHash) soft.uaChanged = true;
	if (row.ipHash && ipHash && row.ipHash !== ipHash) soft.ipChanged = true;

	await prisma.verifyBind.update({
		where: { id: row.id },
		data: { usedAt: new Date() },
	});

	return { ok: true, softMismatch: soft, bindId: row.id };
}

/** Best-effort purge of expired binds. */
async function sweepExpired(prisma, limit = 200) {
	if (!prisma?.verifyBind) return 0;
	const result = await prisma.verifyBind.deleteMany({
		where: { expiresAt: { lt: new Date() } },
		// Prisma deleteMany has no take; delete all expired is fine for small volume.
	});
	return result.count;
}

module.exports = {
	BIND_TTL_MS,
	createBind,
	consumeBind,
	sweepExpired,
	mintNonce,
};
