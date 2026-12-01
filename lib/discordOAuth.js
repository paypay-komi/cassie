const axios = require("axios");
const { env } = require("node:process");

const TOKEN_URL = "https://discord.com/api/oauth2/token";
const REFRESH_SKEW_MS = 60_000;

const refreshInflight = new Map();

function sessionExpiredError() {
	const err = new Error("session_expired");
	err.status = 401;
	return err;
}

function saveTokenResponse(session, data, { persist = true } = {}) {
	session.accessToken = data.access_token;
	if (data.refresh_token) session.refreshToken = data.refresh_token;

	const expiresIn = Number(data.expires_in);
	if (Number.isFinite(expiresIn) && expiresIn > 0) {
		session.tokenExpiresAt = Date.now() + expiresIn * 1000;
	}

	if (persist && typeof session.save === "function") session.save(() => {});
}

function clearTokens(session) {
	delete session.accessToken;
	delete session.refreshToken;
	delete session.tokenExpiresAt;
}

async function refreshAccessToken(session) {
	if (!session?.user?.id || !session?.refreshToken) {
		throw sessionExpiredError();
	}

	const key = session.refreshToken;
	const pending = refreshInflight.get(key);

	if (pending) {
		try {
			const data = await pending;
			saveTokenResponse(session, data);
			return data.access_token;
		} catch (err) {
			if (err.status === 401) clearTokens(session);
			throw err;
		}
	}

	const request = axios
		.post(
			TOKEN_URL,
			new URLSearchParams({
				client_id: env.DISCORD_CLIENT_ID,
				client_secret: env.DISCORD_CLIENT_SECRET,
				grant_type: "refresh_token",
				refresh_token: session.refreshToken,
			}),
			{
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
			},
		)
		.then((res) => res.data)
		.catch((err) => {
			const status = err.response?.status;
			const invalidGrant = status === 400 || status === 401;
			if (invalidGrant) clearTokens(session);

			const failed = new Error(
				invalidGrant ? "session_expired" : "token_refresh_failed",
			);
			failed.status = invalidGrant ? 401 : 502;
			throw failed;
		});

	refreshInflight.set(key, request);

	try {
		const data = await request;
		saveTokenResponse(session, data);
		return data.access_token;
	} finally {
		refreshInflight.delete(key);
	}
}

async function ensureAccessToken(session) {
	if (!session?.accessToken) {
		if (!session?.refreshToken) throw sessionExpiredError();
		return refreshAccessToken(session);
	}

	if (
		session.tokenExpiresAt &&
		session.tokenExpiresAt - Date.now() <= REFRESH_SKEW_MS
	) {
		if (session.refreshToken) return refreshAccessToken(session);
		return session.accessToken;
	}

	return session.accessToken;
}

module.exports = {
	clearTokens,
	ensureAccessToken,
	refreshAccessToken,
	saveTokenResponse,
};
