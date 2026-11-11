const db = require("../../../db");
const tickets = require("../../../lib/tickets");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { getLogger } = require("../../../lib/logger");

const log = getLogger("TicketOptionAPI");

const CUSTOM_EMOJI = /^<a?:[a-zA-Z0-9_]+:\d{17,20}>$/;
const UNICODE_EMOJI =
	/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|\u200D(?:\p{Extended_Pictographic}|\p{Regional_Indicator})|\p{Regional_Indicator})*$/u;

function cleanLabel(value) {
	return String(value ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 100);
}

function cleanEmoji(value) {
	const emoji = String(value ?? "").trim().slice(0, 100);
	if (!emoji) return null;
	return CUSTOM_EMOJI.test(emoji) || UNICODE_EMOJI.test(emoji) ? emoji : null;
}

function optionName(label, options) {
	const base =
		label
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 50) || "option";
	let name = base;
	let suffix = 2;
	while (options.some((option) => option.name === name)) {
		const tail = `-${suffix++}`;
		name = `${base.slice(0, 50 - tail.length)}${tail}`;
	}
	return name;
}

async function resolveRoles(guild, value) {
	if (value === undefined) return undefined;
	if (!Array.isArray(value)) return { error: "support roles must be an array" };

	const ids = [...new Set(value.map((id) => String(id ?? "").trim()).filter(Boolean))];
	for (const id of ids) {
		const cached = guild.roles.cache?.get?.(id);
		const role = cached || (await guild.roles.fetch(id).catch(() => null));
		if (!role) return { error: "one or more support roles no longer exist" };
	}
	return { ids };
}

module.exports = {
	path: "/api/data/guild-tickets-option",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, panelId, action, optionId, label, emoji, style, supportRoles } = req.body || {};
		if (!guildId || !panelId || !action) {
			return res.status(400).json({ ok: false, error: "missing guildId, panelId, or action" });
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

			const refresh = async () =>
				tickets
					.refreshPanel({
						client,
						guild,
						prisma: db.prisma,
						panel,
					})
					.catch((err) => {
						log.error("Ticket panel refresh failed: " + err.message);
						return { error: "panel refresh failed" };
					});

			if (action === "add") {
				const clean = cleanLabel(label);
				if (!clean) {
					return res.status(400).json({ ok: false, error: "option label is required" });
				}
				if (panel.options.length >= 25) {
					return res.status(409).json({ ok: false, error: "a ticket panel can have at most 25 options" });
				}
				if (panel.options.some((option) => option.label.toLowerCase() === clean.toLowerCase())) {
					return res.status(409).json({ ok: false, error: "that option label already exists" });
				}

				const cleanStyle = style === undefined ? 1 : Number.parseInt(style, 10);
				if (!Number.isFinite(cleanStyle) || cleanStyle < 1 || cleanStyle > 4) {
					return res.status(400).json({ ok: false, error: "option style must be 1, 2, 3, or 4" });
				}

				const cleanEmojiValue = emoji === undefined ? "🎟️" : cleanEmoji(emoji);
				if (emoji !== undefined && String(emoji ?? "").trim() && !cleanEmojiValue) {
					return res.status(400).json({ ok: false, error: "that emoji is not valid" });
				}

				const roleResult = await resolveRoles(guild, supportRoles);
				if (roleResult?.error) {
					return res.status(400).json({ ok: false, error: roleResult.error });
				}
				const inheritedRoles = [
					...new Set(panel.options.flatMap((option) => option.supportRoles || [])),
				];

				const option = await db.prisma.ticketOption.create({
					data: {
						panelId: panel.id,
						name: optionName(clean, panel.options),
						label: clean,
						style: cleanStyle,
						emoji: cleanEmojiValue,
						categoryId: panel.categoryId,
						supportRoles: roleResult?.ids ?? inheritedRoles,
					},
				});

				const refreshed = await refresh();
				if (refreshed.error) {
					return res.json({
						ok: true,
						option,
						panelUpdated: false,
						warning: "Option saved, but the Discord panel could not be refreshed. Check the panel channel permissions, then try again or use Set Up Tickets to repair it.",
					});
				}
				return res.json({ ok: true, option, panel: refreshed.panel, panelUpdated: true });
			}

			if (action === "update") {
				if (!optionId) {
					return res.status(400).json({ ok: false, error: "missing optionId" });
				}
				const option = panel.options.find((item) => item.id === optionId);
				if (!option) {
					return res.status(404).json({ ok: false, error: "ticket option not found" });
				}

				const data = {};
				if (label !== undefined) {
					const clean = cleanLabel(label);
					if (!clean) {
						return res.status(400).json({ ok: false, error: "option label is required" });
					}
					const duplicate = panel.options.find(
						(item) =>
							item.id !== option.id &&
							item.label.toLowerCase() === clean.toLowerCase(),
					);
					if (duplicate) {
						return res.status(409).json({ ok: false, error: "that option label already exists" });
					}
					data.label = clean;
				}

				if (emoji !== undefined) {
					const cleanEmojiValue = cleanEmoji(emoji);
					if (String(emoji ?? "").trim() && !cleanEmojiValue) {
						return res.status(400).json({ ok: false, error: "that emoji is not valid" });
					}
					data.emoji = cleanEmojiValue;
				}

				if (style !== undefined) {
					const cleanStyle = Number.parseInt(style, 10);
					if (!Number.isFinite(cleanStyle) || cleanStyle < 1 || cleanStyle > 4) {
						return res.status(400).json({ ok: false, error: "option style must be 1, 2, 3, or 4" });
					}
					data.style = cleanStyle;
				}

				const roleResult = await resolveRoles(guild, supportRoles);
				if (roleResult?.error) {
					return res.status(400).json({ ok: false, error: roleResult.error });
				}
				if (roleResult?.ids) data.supportRoles = roleResult.ids;

				if (!Object.keys(data).length) {
					return res.status(400).json({ ok: false, error: "no changes provided" });
				}

				const updated = await db.prisma.ticketOption.update({
					where: { id: option.id },
					data,
				});

				const refreshed = await refresh();
				if (refreshed.error) {
					return res.json({
						ok: true,
						option: updated,
						panelUpdated: false,
						warning: "Option saved, but the Discord panel could not be refreshed. Check the panel channel permissions, then try again or use Set Up Tickets to repair it.",
					});
				}
				return res.json({ ok: true, option: updated, panel: refreshed.panel, panelUpdated: true });
			}

			if (action === "remove") {
				if (!optionId) {
					return res.status(400).json({ ok: false, error: "missing optionId" });
				}
				const option = panel.options.find((item) => item.id === optionId);
				if (!option) {
					return res.status(404).json({ ok: false, error: "ticket option not found" });
				}
				if (panel.options.length <= 1) {
					return res.status(409).json({ ok: false, error: "keep at least one ticket option configured" });
				}

				await db.prisma.ticketOption.delete({ where: { id: option.id } });

				const refreshed = await refresh();
				if (refreshed.error) {
					return res.json({
						ok: true,
						optionId: option.id,
						panelUpdated: false,
						warning: "Option removed, but the Discord panel could not be refreshed. Check the panel channel permissions, then try again or use Set Up Tickets to repair it.",
					});
				}
				return res.json({ ok: true, optionId: option.id, panel: refreshed.panel, panelUpdated: true });
			}

			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			log.error("Ticket option update failed: " + err.message);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
