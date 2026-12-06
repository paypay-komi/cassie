const axios = require("axios");
const { env } = require("node:process");
const { saveTokenResponse } = require("../lib/discordOAuth");
const { safeNextPath } = require("../lib/safeRedirect");

const DISCORD_ISSUER = "https://discord.com";

module.exports = {
	path: "/auth/discord/callback",
	method: "get",

	handler: async (req, res) => {
		const code = req.query.code;
		if (!code) return res.status(400).send("No code provided");

		if (req.query.iss !== DISCORD_ISSUER) {
			return res.status(400).send("Invalid issuer");
		}

		// Validate state to prevent CSRF
		const state = req.query.state;
		if (!state || state !== req.session.oauthState) {
			return res.status(400).send("Invalid state parameter - possible CSRF attack");
		}
		delete req.session.oauthState;

		try {
			// exchange code for access token
			const tokenRes = await axios.post(
				"https://discord.com/api/oauth2/token",
				new URLSearchParams({
					client_id: env.DISCORD_CLIENT_ID,
					client_secret: env.DISCORD_CLIENT_SECRET,
					grant_type: "authorization_code",
					code,
					redirect_uri: `${env.BASE_URL}/auth/discord/callback`,
				}),
				{
					headers: {
						"Content-Type": "application/x-www-form-urlencoded",
					},
				},
			);

			const accessToken = tokenRes.data.access_token;

			// fetch user
			const userRes = await axios.get(
				"https://discord.com/api/users/@me",
				{
					headers: {
						Authorization: `Bearer ${accessToken}`,
					},
				},
			);

			const user = userRes.data;

			// store session
			req.session.user = {
				id: user.id,
				username: user.username,
				avatar: user.avatar,
			};

			saveTokenResponse(req.session, tokenRes.data, { persist: false });

			const next = safeNextPath(req.session.oauthNext, "/dashboard");
			delete req.session.oauthNext;

			return req.session.save((saveErr) => {
				if (saveErr) {
					console.error("Session save failed after OAuth:", saveErr);
					return res.status(500).send("Session error");
				}

				return res.redirect(next);
			});
		} catch (err) {
			console.error("OAuth failed:", err.response?.status ?? err.message);

			if (err.response?.status === 400) {
				return res.status(400).send("Invalid or expired code");
			}

			return res.status(500).send("OAuth failed");
		}
	},
};
