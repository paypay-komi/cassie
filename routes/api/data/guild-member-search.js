const { requireGuildAccess } = require("../../../lib/guildGuard");

module.exports = {
	path: "/api/data/guild-member-search",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const guildId = req.query.guildId;
		const query = (req.query.q || "").trim();

		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		if (query.length < 2) {
			return res.json({ ok: true, members: [] });
		}

		try {
			const client = req.app?.locals?.client;
			if (!client) {
				return res.status(500).json({ ok: false, error: "client not available" });
			}

			let guild = client.guilds.cache.get(guildId);

			// Resolve a user ID or mention directly, since name search won't find it.
			const userId = query.match(/^(?:<@!?)?(\d{17,20})>?$/)?.[1];
			if (userId) {
				const findMember = async (c, { id, uid }) => {
					const g = c.guilds.cache.get(id);
					if (!g) return null;
					const m = await g.members.fetch(uid).catch(() => null);
					return m ? [{ id: m.id, username: m.user.username, displayName: m.displayName }] : [];
				};
				const context = { id: guildId, uid: userId };
				let members = guild ? await findMember(client, context) : null;
				if (!members && client.shard) {
					const results = await client.shard.broadcastEval(findMember, { context });
					members = results.find(Boolean) || null;
				}
				members = members || [];
				// Overrides may target users who are not in the server, like the bot commands.
				if (!members.length && req.query.includeUsers === "1") {
					const user = await client.users.fetch(userId).catch(() => null);
					if (user) members = [{ id: user.id, username: user.username, displayName: user.globalName || user.username }];
				}
				return res.json({ ok: true, members });
			}

			const fetchMembers = async (g) => {
				try {
					const fetched = await g.members.fetch({ query, limit: 15 });
					return fetched.map((m) => ({
						id: m.id,
						username: m.user.username,
						displayName: m.displayName,
					}));
				} catch {
					// Fall back to cache if search fails
					return g.members.cache
						.filter(
							(m) =>
								m.user.username.toLowerCase().includes(query) ||
								(m.displayName && m.displayName.toLowerCase().includes(query)),
						)
						.map((m) => ({
							id: m.id,
							username: m.user.username,
							displayName: m.displayName,
						}));
				}
			};

			if (!guild && client.shard) {
				const results = await client.shard.broadcastEval(
					(c, { id, q }) => {
						const g = c.guilds.cache.get(id);
						if (!g) return null;
						return g.members
							.fetch({ query: q, limit: 15 })
							.then((fetched) =>
								fetched.map((m) => ({
									id: m.id,
									username: m.user.username,
									displayName: m.displayName,
								})),
							)
							.catch(() => {
								// Fall back to cache
								return g.members.cache
									.filter(
										(m) =>
											m.user.username.toLowerCase().includes(q) ||
											(m.displayName && m.displayName.toLowerCase().includes(q)),
									)
									.map((m) => ({
										id: m.id,
										username: m.user.username,
										displayName: m.displayName,
									}));
							});
					},
					{ context: { id: guildId, q: query } },
				);
				const found = results.find((r) => r !== null);
				if (found) return res.json({ ok: true, members: found });
				return res.json({ ok: true, members: [] });
			}

			if (!guild) {
				return res.json({ ok: true, members: [] });
			}

			const members = await fetchMembers(guild);
			return res.json({ ok: true, members });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
