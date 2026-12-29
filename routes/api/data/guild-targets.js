const { requireGuildAccess } = require("../../../lib/guildGuard");
const { maxBitrateKbps } = require("../../../lib/voiceMaster");

module.exports = {
	path: "/api/data/guild-targets",
	method: "get",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const guildId = req.query.guildId;
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		const forceRefresh = req.query.refresh === "1";

		try {
			const client = req.app?.locals?.client;
			if (!client) {
				return res.status(500).json({ ok: false, error: "client not available" });
			}

			const botUser = client.user ? { id: client.user.id, username: client.user.username, avatar: client.user.displayAvatarURL() } : null;

			let guild = client.guilds.cache.get(guildId);
			if (guild && forceRefresh) {
				await guild.channels.fetch().catch(() => {});
			}

			const byName = (a, b) =>
				String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base", numeric: true });

			const channelTypes = [0, 2, 4, 5];
			const buildChannels = (g) =>
				g.channels.cache
					.filter((ch) => channelTypes.includes(ch.type))
					.map((ch) => ({ id: ch.id, name: ch.name, type: ch.type }))
					.sort(byName);

			const buildRoles = (g) =>
				g.roles.cache
					.filter((r) => r.id !== guildId)
					.map((r) => ({ id: r.id, name: r.name, color: r.hexColor, managed: r.managed, position: r.position }))
					.sort(byName);

			const buildEmojis = (g) =>
				g.emojis.cache
					.map((e) => ({ id: e.id, name: e.name, animated: e.animated }))
					.sort(byName);

			const buildMembers = (g) =>
				g.members.cache
					.map((m) => ({
						id: m.id,
						username: m.user.username,
						displayName: m.displayName,
					}))
					.sort((a, b) =>
						String(a.displayName || a.username || "").localeCompare(
							String(b.displayName || b.username || ""),
							undefined,
							{ sensitivity: "base", numeric: true },
						));

			if (!guild && client.shard) {
				const results = await client.shard.broadcastEval(
					async (c, { id, guildId, refresh }) => {
						const g = c.guilds.cache.get(id);
						if (!g) return null;
						if (refresh) await g.channels.fetch().catch(() => {});
						const byName = (a, b) =>
							String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base", numeric: true });
						const chTypes = [0, 2, 4, 5];
						const chFiltered = g.channels.cache
							.filter((ch) => chTypes.includes(ch.type))
							.map((ch) => ({ id: ch.id, name: ch.name, type: ch.type }))
							.sort(byName);
						const rFiltered = g.roles.cache
							.filter((r) => r.id !== guildId)
							.map((r) => ({ id: r.id, name: r.name, color: r.hexColor, managed: r.managed, position: r.position }))
							.sort(byName);
						const mFiltered = g.members.cache
							.map((m) => ({
								id: m.id,
								username: m.user.username,
								displayName: m.displayName,
							}))
							.sort((a, b) =>
								String(a.displayName || a.username || "").localeCompare(
									String(b.displayName || b.username || ""),
									undefined,
									{ sensitivity: "base", numeric: true },
								));
						const eFiltered = g.emojis.cache
							.map((e) => ({ id: e.id, name: e.name, animated: e.animated }))
							.sort(byName);
						return { channels: chFiltered, roles: rFiltered, members: mFiltered, emojis: eFiltered, maximumBitrate: g.maximumBitrate };
					},
					{ context: { id: guildId, guildId, refresh: forceRefresh } },
				);
				const found = results.find((r) => r !== null);
				if (found) {
					const { maximumBitrate, ...targets } = found;
					return res.json({ ok: true, botUser, ...targets, maxBitrateKbps: maxBitrateKbps({ maximumBitrate }) });
				}
				return res.json({ ok: true, botUser, channels: [], roles: [], members: [], emojis: [] });
			}

			if (!guild) {
				return res.json({ ok: true, botUser, channels: [], roles: [], members: [], emojis: [] });
			}

			return res.json({
				ok: true,
				botUser,
				channels: buildChannels(guild),
				roles: buildRoles(guild),
				members: buildMembers(guild),
				emojis: buildEmojis(guild),
				maxBitrateKbps: maxBitrateKbps(guild),
			});
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
