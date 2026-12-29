const { ChannelType } = require("discord.js");
const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const vm = require("../../../lib/voiceMaster");

function cleanName(value) {
	return String(value ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 100);
}

function isVoiceChannel(channel) {
	return channel?.type === ChannelType.GuildVoice;
}

async function refreshPanel(client, guild) {
	try {
		return await vm.refreshPanel({
			client,
			guild,
			prisma: db.prisma,
		});
	} catch (err) {
		console.error("VoiceMaster panel refresh failed:", err);
		return { ok: false, reason: "panel-refresh-failed" };
	}
}

module.exports = {
	path: "/api/data/guild-voicemaster-hubs",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, channelId, originalChannelId, name } = req.body || {};
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		const client = req.app?.locals?.client;
		if (!client) {
			return res.status(500).json({ ok: false, error: "client not available" });
		}

		const guild = await client.guilds.fetch(guildId).catch(() => null);
		if (!guild) {
			return res.status(404).json({ ok: false, error: "guild not found" });
		}

		try {
			if (action === "add") {
				if (!channelId) {
					return res.status(400).json({ ok: false, error: "missing channelId" });
				}

				const channel = await guild.channels.fetch(channelId).catch(() => null);
				if (!isVoiceChannel(channel)) {
					return res.status(400).json({ ok: false, error: "voice channel not found" });
				}

				// Without a custom name, keep the channel's current name like the vm hub command.
				const hubName = cleanName(name) || channel.name;

				const existing = await db.prisma.voiceMasterHub.findUnique({
					where: { guildId_channelId: { guildId, channelId } },
				});
				if (existing) {
					return res.status(409).json({
						ok: false,
						error: "this channel is already a hub; use Edit instead",
					});
				}

				if (hubName !== channel.name && hubName !== cleanName(channel.name)) {
					try {
						await channel.setName(hubName, "VoiceMaster hub name");
					} catch {
						return res.status(403).json({
							ok: false,
							error: "could not rename the hub channel; check the name and Manage Channels",
						});
					}
				}

				const hub = await db.prisma.voiceMasterHub.create({
					data: { guildId, channelId, name: channel.name },
				});
				const panel = await refreshPanel(client, guild);
				return res.json({ ok: true, hub, panelUpdated: panel.ok });
			}

			if (action === "edit") {
				if (!originalChannelId || !channelId || !name) {
					return res.status(400).json({
						ok: false,
						error: "missing originalChannelId, channelId, or name",
					});
				}

				const hubName = cleanName(name);
				if (!hubName) {
					return res.status(400).json({ ok: false, error: "hub name is required" });
				}

				const existing = await db.prisma.voiceMasterHub.findUnique({
					where: {
						guildId_channelId: { guildId, channelId: originalChannelId },
					},
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "hub not found" });
				}

				const channel = await guild.channels.fetch(channelId).catch(() => null);
				if (!isVoiceChannel(channel)) {
					return res.status(400).json({ ok: false, error: "voice channel not found" });
				}

				if (channelId !== originalChannelId) {
					const conflict = await db.prisma.voiceMasterHub.findUnique({
						where: { guildId_channelId: { guildId, channelId } },
					});
					if (conflict) {
						return res.status(409).json({
							ok: false,
							error: "that channel is already a hub",
						});
					}
				}

				if (hubName !== channel.name && hubName !== cleanName(channel.name)) {
					try {
						await channel.setName(hubName, "VoiceMaster hub name");
					} catch {
						return res.status(403).json({
							ok: false,
							error: "could not rename the hub channel; check the name and Manage Channels",
						});
					}
				}

				const hub = await db.prisma.voiceMasterHub.update({
					where: {
						guildId_channelId: { guildId, channelId: originalChannelId },
					},
					data: { channelId, name: channel.name },
				});
				const panel = await refreshPanel(client, guild);
				return res.json({ ok: true, hub, panelUpdated: panel.ok });
			}

			if (action === "recreate") {
				if (!channelId) {
					return res.status(400).json({ ok: false, error: "missing channelId" });
				}

				const existing = await db.prisma.voiceMasterHub.findUnique({
					where: { guildId_channelId: { guildId, channelId } },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "hub not found" });
				}

				const oldChannel = await guild.channels.fetch(channelId).catch(() => null);
				if (oldChannel) {
					return res.status(409).json({
						ok: false,
						error: "the hub channel still exists; use Edit to relink or rename it",
					});
				}

				const cfg = await vm.getConfig(db.prisma, guildId);
				if (!cfg?.categoryId) {
					return res.status(409).json({
						ok: false,
						error: "VoiceMaster category is missing; run Repair setup first",
					});
				}

				const category = await guild.channels.fetch(cfg.categoryId).catch(() => null);
				if (category?.type !== ChannelType.GuildCategory) {
					return res.status(409).json({
						ok: false,
						error: "VoiceMaster category is missing; run Repair setup first",
					});
				}

				const channel = await guild.channels.create({
					name: vm.sanitizeChannelName(existing.name, vm.HUB_CHANNEL_NAME),
					type: ChannelType.GuildVoice,
					parent: category.id,
					userLimit: 0,
					reason: "VoiceMaster hub repair",
				}).catch((err) => {
					console.error("Failed to recreate VoiceMaster hub:", err);
					return null;
				});
				if (!channel) {
					return res.status(500).json({ ok: false, error: "failed to create the hub channel" });
				}

				const hub = await db.prisma.voiceMasterHub.update({
					where: { guildId_channelId: { guildId, channelId } },
					data: { channelId: channel.id, name: channel.name },
				});
				const panel = await refreshPanel(client, guild);
				return res.json({ ok: true, hub, panelUpdated: panel.ok });
			}

			if (action === "remove") {
				if (!channelId) {
					return res.status(400).json({ ok: false, error: "missing channelId" });
				}

				await db.prisma.voiceMasterHub.deleteMany({ where: { guildId, channelId } });
				const panel = await refreshPanel(client, guild);
				return res.json({ ok: true, panelUpdated: panel.ok });
			}

			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			console.error("VoiceMaster hub action failed:", err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
