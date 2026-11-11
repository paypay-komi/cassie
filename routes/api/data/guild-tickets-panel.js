const { ChannelType } = require("discord.js");
const db = require("../../../db");
const tickets = require("../../../lib/tickets");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { getLogger } = require("../../../lib/logger");

const log = getLogger("TicketPanelAPI");

function cleanName(value) {
	return String(value ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 100);
}

function cleanId(value) {
	const id = String(value ?? "").trim();
	return id || null;
}

async function resolveChannel(guild, channelId, type) {
	if (!channelId) return null;
	const cached = guild.channels.cache?.get?.(channelId);
	const channel = cached || (await guild.channels.fetch(channelId).catch(() => null));
	return channel && channel.type === type ? channel : null;
}

module.exports = {
	path: "/api/data/guild-tickets-panel",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, panelId, name, channelId, categoryId, maxOpen } = req.body || {};
		if (!guildId || !panelId) {
			return res.status(400).json({ ok: false, error: "missing guildId or panelId" });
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
			const panel = await db.prisma.ticketPanel.findFirst({
				where: { id: panelId, guildId },
				include: { options: true },
			});
			if (!panel) {
				return res.status(404).json({ ok: false, error: "ticket panel not found" });
			}

			const data = {};
			let targetChannel = null;

			if (name !== undefined) {
				const panelName = cleanName(name);
				if (!panelName) {
					return res.status(400).json({ ok: false, error: "panel name is required" });
				}
				const duplicate = await db.prisma.ticketPanel.findFirst({
					where: { guildId, name: panelName, NOT: { id: panel.id } },
					select: { id: true },
				});
				if (duplicate) {
					return res.status(409).json({ ok: false, error: "a ticket panel with that name already exists" });
				}
				data.name = panelName;
			}

			if (channelId !== undefined) {
				targetChannel = await resolveChannel(guild, cleanId(channelId), ChannelType.GuildText);
				if (!targetChannel) {
					return res.status(400).json({ ok: false, error: "select a valid text channel for the panel" });
				}
			}

			if (categoryId !== undefined) {
				const nextCategoryId = cleanId(categoryId);
				if (nextCategoryId) {
					const category = await resolveChannel(guild, nextCategoryId, ChannelType.GuildCategory);
					if (!category) {
						return res.status(400).json({ ok: false, error: "select a valid ticket category" });
					}
				}
				data.categoryId = nextCategoryId;
			}

			if (maxOpen !== undefined) {
				const limit = Number.parseInt(maxOpen, 10);
				if (!Number.isFinite(limit) || limit < 0 || limit > 100) {
					return res.status(400).json({ ok: false, error: "max open must be between 0 and 100" });
				}
				data.maxOpen = limit;
			}

			if (!Object.keys(data).length && !targetChannel) {
				return res.status(400).json({ ok: false, error: "no changes provided" });
			}

			const previousChannelId = panel.channelId;
			const previousMessageId = panel.messageId;
			const previousCategoryId = panel.categoryId;
			const updated = Object.keys(data).length
				? await db.prisma.ticketPanel.update({
						where: { id: panel.id },
						data,
						include: { options: true },
					})
				: panel;

			if (data.categoryId !== undefined && data.categoryId !== previousCategoryId) {
				await db.prisma.ticketOption.updateMany({
					where: { panelId: panel.id, categoryId: previousCategoryId },
					data: { categoryId: data.categoryId },
				});
			}

			const refreshed = await tickets
				.refreshPanel({
					client,
					guild,
					prisma: db.prisma,
					panel: updated,
					panelChannel: targetChannel,
				})
				.catch((err) => {
					log.error("Ticket panel refresh failed: " + err.message);
					return { error: "panel refresh failed" };
				});

			if (refreshed.error) {
				return res.json({
					ok: true,
					panel: updated,
					panelUpdated: false,
					warning: "Saved, but the Discord ticket panel could not be refreshed. Check the panel channel permissions, then try again or use Set Up Tickets to repair it.",
				});
			}

			let oldPanelRemoved = true;
			if (
				previousChannelId &&
				previousMessageId &&
				previousChannelId !== refreshed.channel.id
			) {
				const oldChannel = await guild.channels.fetch(previousChannelId).catch(() => null);
				if (oldChannel) {
					const oldMessage = await oldChannel.messages
						.fetch(previousMessageId)
						.catch(() => null);
					if (oldMessage) {
						oldPanelRemoved = await oldMessage.delete().then(() => true).catch(() => false);
					}
				}
			}

			return res.json({
				ok: true,
				panel: refreshed.panel,
				panelUpdated: true,
				oldPanelRemoved,
			});
		} catch (err) {
			log.error("Ticket panel update failed: " + err.message);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
