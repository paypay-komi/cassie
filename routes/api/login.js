const crypto = require("crypto");
const { safeNextPath } = require("../../lib/safeRedirect");

module.exports = {
	path: "/login",
	method: "get",

	handler: (req, res) => {
		// Generate a random state to prevent CSRF on the OAuth callback
		const state = crypto.randomBytes(16).toString("hex");
		req.session.oauthState = state;
		// Optional same-origin page to return to after login (e.g. /timezone).
		req.session.oauthNext = safeNextPath(req.query?.next, "");

		// Explicitly save the session before redirecting so the state
		// is guaranteed to be in the store when the callback arrives.
		req.session.save((err) => {
			if (err) {
				console.error("Session save failed before OAuth redirect:", err);
				return res.status(500).send("Session error");
			}

			const params = new URLSearchParams({
				client_id: process.env.DISCORD_CLIENT_ID,
				redirect_uri: `${process.env.BASE_URL}/auth/discord/callback`,
				response_type: "code",
				scope: "identify guilds",
				state,
			});

			return res.redirect(
				`https://discord.com/oauth2/authorize?${params.toString()}`,
			);
		});
	},
};
