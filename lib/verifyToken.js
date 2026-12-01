// Short-lived, HMAC-signed tokens linking a (guild, user) pair to the public
// verification page.
const crypto = require("crypto");

function secret() {
	return (
		process.env.ALTGUARD_TOKEN_SECRET ||
		process.env.SESSION_SECRET ||
		"cassie-altguard-token-dev-secret"
	);
}

function sign(payload) {
	return crypto.createHmac("sha256", secret()).update(payload).digest("hex");
}

const SNOWFLAKE = /^\d{17,20}$/;

function createToken(guildId, userId, ttlMs = 30 * 60 * 1000) {
	const exp = Date.now() + ttlMs;
	const payload = `${guildId}.${userId}.${exp}`;
	return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
	if (!token || typeof token !== "string") return null;
	const parts = token.split(".");
	if (parts.length !== 4) return null;
	const [guildId, userId, expStr, sig] = parts;
	if (!SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(userId)) return null;

	const expected = sign(`${guildId}.${userId}.${expStr}`);
	const given = Buffer.from(sig);
	const want = Buffer.from(expected);
	if (given.length !== want.length) return null;
	if (!crypto.timingSafeEqual(given, want)) return null;

	const exp = Number(expStr);
	if (!Number.isFinite(exp) || Date.now() > exp) return null;
	return { guildId, userId };
}

function baseUrl() {
	return String(process.env.BASE_URL || "").replace(/\/+$/, "");
}

function buildVerifyUrl(guildId, userId, ttlMs) {
	const base = baseUrl();
	if (!base) return "";
	return `${base}/verify?token=${createToken(guildId, userId, ttlMs)}`;
}

function buildVerifyLink(guildId, userId, ttlMs, text = "Verify now") {
	const url = buildVerifyUrl(guildId, userId, ttlMs);
	return url ? `[${text}](${url})` : "";
}

module.exports = {
	createToken,
	verifyToken,
	buildVerifyUrl,
	buildVerifyLink,
	baseUrl,
};

