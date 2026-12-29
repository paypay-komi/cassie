const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { maxBitrateKbps } = require("../../../lib/voiceMaster");

// Resolve the guild's bitrate cap, asking other shards when it isn't cached here.
async function guildMaxBitrate(client, guildId) {
	const guild = client?.guilds?.cache?.get(guildId);
	if (guild) return maxBitrateKbps(guild);
	if (client?.shard) {
		const results = await client.shard.broadcastEval(
			(c, { id }) => c.guilds.cache.get(id)?.maximumBitrate ?? null,
			{ context: { id: guildId } },
		);
		const maximumBitrate = results.find((r) => r !== null);
		if (maximumBitrate) return maxBitrateKbps({ maximumBitrate });
	}
	return maxBitrateKbps(null);
}

module.exports = {
	path: "/api/data/guild-voicemaster-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, config } = req.body || {};
		if (!guildId) {
			return res.status(400).json({ ok: false, error: "missing guildId" });
		}
		if (!config || typeof config !== "object") {
			return res.status(400).json({ ok: false, error: "missing config" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const data = {};
			if (config.enabled !== undefined) data.enabled = !!config.enabled;
			if (config.categoryId !== undefined) data.categoryId = config.categoryId;
			if (config.interfaceEnabled !== undefined) data.interfaceEnabled = !!config.interfaceEnabled;
			if (config.defaultBitrate !== undefined) {
				const max = await guildMaxBitrate(req.app?.locals?.client, guildId);
				const raw = config.defaultBitrate;
				const bitrate = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
				if (!Number.isInteger(bitrate) || bitrate < 8 || bitrate > max) {
					return res.status(400).json({ ok: false, error: `Bitrate must be from 8 to ${max} kbps in this server.` });
				}
				data.defaultBitrate = bitrate;
			}
			if (config.defaultName !== undefined) {
				const name = typeof config.defaultName === "string" ? config.defaultName.replace(/[\r\n]+/g, " ").trim() : "";
				if (!name || name.length > 100) {
					return res.status(400).json({ ok: false, error: "Name template must be 1 to 100 characters." });
				}
				data.defaultName = name;
			}
			if (config.defaultRegion !== undefined) data.defaultRegion = config.defaultRegion;
			if (config.defaultRoleId !== undefined) data.defaultRoleId = config.defaultRoleId;
			if (config.temporary !== undefined) data.temporary = !!config.temporary;

			const result = await db.prisma.voiceMasterConfig.upsert({
				where: { guildId },
				create: { guildId, ...data },
				update: data,
			});

			return res.json({ ok: true, config: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
