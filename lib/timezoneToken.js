// Short-lived, HMAC-signed tokens so a Discord user can open a web link and
// have their timezone auto-detected + saved without sharing a messy secret.
const crypto = require("crypto");

function secret() {
	return (
		process.env.TIMEZONE_TOKEN_SECRET ||
		process.env.SESSION_SECRET ||
		"cassie-timezone-dev-secret"
	);
}

function sign(payload) {
	return crypto.createHmac("sha256", secret()).update(payload).digest("hex");
}

function createToken(userId, ttlMs = 15 * 60 * 1000) {
	const exp = Date.now() + ttlMs;
	const payload = `${userId}.${exp}`;
	return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
	if (!token || typeof token !== "string") return null;
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	const [userId, expStr, sig] = parts;
	if (!/^\d{17,20}$/.test(userId)) return null;

	const expected = sign(`${userId}.${expStr}`);
	const given = Buffer.from(sig);
	const want = Buffer.from(expected);
	if (given.length !== want.length) return null;
	if (!crypto.timingSafeEqual(given, want)) return null;

	const exp = Number(expStr);
	if (!Number.isFinite(exp) || Date.now() > exp) return null;
	return { userId };
}

function buildTimezoneLink(userId, text = "Auto-detect my timezone from this browser") {
	const base = String(process.env.BASE_URL || "").replace(/\/+$/, "");
	if (!base) return "";
	return `[${text}](${base}/timezone?token=${createToken(userId)})`;
}

module.exports = { createToken, verifyToken, buildTimezoneLink };
