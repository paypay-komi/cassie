/**
 * Short-lived verify-session binding: ties a verification POST to the same
 * browser that opened the link (HttpOnly cookie + TLS/UA hashes + nonce).
 *
 * Binding is best-effort. Missing/invalid binds never block verification —
 * they only return softMismatch hints for scoring / logs.
 */
const crypto = require("crypto");
const browserFingerprint = require("./browserFingerprint");

const BIND_TTL_MS = 30 * 60 * 1000;

function mintNonce() {
	return crypto.randomBytes(16).toString("hex");
}

function cookieHmac(guildId, cookieId) {
	return crypto
		.createHmac(
			"sha256",
			process.env.ALTGUARD_HASH_SECRET ||
				process.env.SESSION_SECRET ||
				"cassie-altguard-dev-secret",
		)
		.update(`cookie:${guildId}:${cookieId}`)
		.digest("hex");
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
	const cookieHash = cookieHmac(guildId, cookieId);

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
 * Best-effort consume. Always returns ok:true so verify is never blocked by
 * Cloudflare cookie quirks or a missing bindId from an older page load.
 */
async function consumeBind(
	prisma,
	{ bindId, nonce, guildId, userId, req, ipHash = null },
) {
	const soft = {
		tlsChanged: false,
		uaChanged: false,
		cookieMissing: false,
		ipChanged: false,
		bindSkipped: false,
		bindInvalid: false,
	};

	if (!prisma?.verifyBind) {
		soft.bindSkipped = true;
		return { ok: true, skipped: true, softMismatch: soft };
	}
	if (!bindId || !nonce) {
		soft.bindSkipped = true;
		return { ok: true, skipped: true, softMismatch: soft };
	}

	const row = await prisma.verifyBind.findUnique({ where: { id: String(bindId) } }).catch(() => null);
	if (!row || row.guildId !== guildId || row.userId !== userId) {
		soft.bindInvalid = true;
		return { ok: true, softMismatch: soft };
	}
	if (row.usedAt || new Date(row.expiresAt).getTime() < Date.now()) {
		soft.bindInvalid = true;
		return { ok: true, softMismatch: soft };
	}
	if (row.nonce !== String(nonce)) {
		soft.bindInvalid = true;
		return { ok: true, softMismatch: soft };
	}

	const cookieId = browserFingerprint.readDeviceCookie(req);
	if (!cookieId) soft.cookieMissing = true;
	else if (row.cookieHash && cookieHmac(guildId, cookieId) !== row.cookieHash) {
		// Cookie changed — still allow verify; note the mismatch.
		soft.cookieMissing = true;
	}

	const signals = browserFingerprint.normalizeClientSignals({}, req);
	const version = browserFingerprint.currentHashVersion();
	const tlsHash = browserFingerprint.hashGuildTls(guildId, signals, version);
	const uaHash = browserFingerprint.hashUaFamily(signals, version);
	if (row.tlsHash && tlsHash && row.tlsHash !== tlsHash) soft.tlsChanged = true;
	if (row.uaHash && uaHash && row.uaHash !== uaHash) soft.uaChanged = true;
	if (row.ipHash && ipHash && row.ipHash !== ipHash) soft.ipChanged = true;

	await prisma.verifyBind
		.update({
			where: { id: row.id },
			data: { usedAt: new Date() },
		})
		.catch(() => {});

	return { ok: true, softMismatch: soft, bindId: row.id };
}

/** Best-effort purge of expired binds. */
async function sweepExpired(prisma) {
	if (!prisma?.verifyBind) return 0;
	const result = await prisma.verifyBind.deleteMany({
		where: { expiresAt: { lt: new Date() } },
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
