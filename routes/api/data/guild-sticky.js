const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const sticky = require("../../../lib/sticky");

const CHANNEL_RE = /^\d{17,20}$/;

function cleanEmbeds(value) {
	if (!Array.isArray(value)) return null;
	return value
		.slice(0, 10)
		.map((e) => {
			const out = {};
			if (!e || typeof e !== "object") return null;
			if (e.title) out.title = String(e.title).slice(0, 256);
			if (e.description) out.description = String(e.description).slice(0, 4000);
			if (e.url) out.url = String(e.url);
			if (e.color !== undefined && e.color !== null && e.color !== "") {
				out.color = Number(e.color) || 0;
			}
			if (e.image?.url) out.image = { url: String(e.image.url) };
			if (e.thumbnail?.url) out.thumbnail = { url: String(e.thumbnail.url) };
			if (e.footer?.text) out.footer = { text: String(e.footer.text).slice(0, 2048) };
			if (e.author?.name) out.author = { name: String(e.author.name).slice(0, 256) };
			if (Array.isArray(e.fields)) {
				out.fields = e.fields
					.slice(0, 25)
					.map((f) => ({
						name: String(f?.name || "").slice(0, 256),
						value: String(f?.value || "").slice(0, 1024),
						inline: Boolean(f?.inline),
					}))
					.filter((f) => f.name && f.value);
			}
			return Object.keys(out).length ? out : null;
		})
		.filter(Boolean);
}

function cleanAttachments(value) {
	if (!Array.isArray(value)) return null;
	return value
		.slice(0, 10)
		.map((a) => ({
			url: typeof a?.url === "string" && /^https?:\/\//i.test(a.url) ? a.url : null,
			name: a?.name ? String(a.name).slice(0, 100) : null,
		}))
		.filter((a) => a.url);
}

function isEmptySticky(row) {
	return !row.content &&
		!(Array.isArray(row.embeds) && row.embeds.length) &&
		!(Array.isArray(row.attachments) && row.attachments.length);
}

// Repost the sticky and return why it could not be posted, or null on success.
async function repost(client, row) {
	if (!row.enabled) return "This sticky is disabled. Enable it to post it.";
	if (isEmptySticky(row)) return "This sticky has no text, embed, or attachments to post.";
	if (!client) return "The bot is unavailable, so the sticky could not be posted.";
	try {
		const sent = await sticky.refresh(client, row);
		if (sent) return null;
	} catch (err) {
		console.error("Sticky repost failed:", err);
	}
	return "Could not post the sticky. Check the channel and the bot's permissions.";
}

module.exports = {
	path: "/api/data/guild-sticky",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, channelId } = req.body || {};
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		const client = req.app?.locals?.client;

		try {
			if (action === "remove") {
				if (!channelId || !CHANNEL_RE.test(String(channelId))) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const existing = await db.prisma.stickyMessage.findFirst({
					where: { guildId, channelId },
				});
				if (existing && client) {
					await sticky.deleteLast(client, existing).catch(() => {});
					await sticky.removeAssets(existing.id).catch(() => {});
				}
				await db.prisma.stickyMessage.deleteMany({
					where: { guildId, channelId },
				});
				sticky.invalidateChannel(channelId);
				return res.json({ ok: true });
			}

			if (action === "toggle") {
				if (!channelId || !CHANNEL_RE.test(String(channelId))) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const enabled = Boolean(req.body.enabled);
				const existing = await db.prisma.stickyMessage.findFirst({
					where: { guildId, channelId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "sticky not found" });
				}
				await db.prisma.stickyMessage.update({
					where: { id: existing.id },
					data: { enabled },
				});
				sticky.invalidateChannel(channelId);
				if (enabled) {
					const warning = await repost(client, { ...existing, enabled });
					return res.json(warning ? { ok: true, warning } : { ok: true });
				}
				if (client) await sticky.deleteLast(client, existing).catch(() => {});
				return res.json({ ok: true });
			}

			if (action === "refresh") {
				if (!channelId || !CHANNEL_RE.test(String(channelId))) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const existing = await db.prisma.stickyMessage.findFirst({
					where: { guildId, channelId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "sticky not found" });
				}
				sticky.invalidateChannel(channelId);
				const error = await repost(client, existing);
				if (error) return res.status(409).json({ ok: false, error });
				return res.json({ ok: true });
			}

			if (action === "save") {
				if (!channelId || !CHANNEL_RE.test(String(channelId))) {
					return res.status(400).json({ ok: false, error: "invalid channel" });
				}
				const data = {};
				if (req.body.content !== undefined) {
					const content = String(req.body.content);
					// Sticky text is sent as plain message content, which Discord caps at 2000.
					if (content.length > 2000) {
						return res.status(400).json({ ok: false, error: "Sticky text must be 2000 characters or fewer." });
					}
					data.content = content;
				}
				if (req.body.debounceSeconds !== undefined) {
					data.debounceSeconds = Math.min(
						3600,
						Math.max(1, Number.parseInt(req.body.debounceSeconds, 10) || 5),
					);
				}
				if (req.body.embeds !== undefined) data.embeds = cleanEmbeds(req.body.embeds);

				let row = await db.prisma.stickyMessage.upsert({
					where: { guildId_channelId: { guildId, channelId } },
					create: { guildId, channelId, ...data },
					update: data,
				});

				if (req.body.attachments !== undefined) {
					const clean = cleanAttachments(req.body.attachments) || [];
					const downloaded = await sticky.downloadAssets({
						id: row.id,
						attachments: clean,
					}, row.attachments);
					row = await db.prisma.stickyMessage.update({
						where: { id: row.id },
						data: { attachments: downloaded },
					});
				}

				sticky.invalidateChannel(channelId);
				// The row is already saved, so report posting problems as a warning.
				// Disabled and empty stickies are intentionally not posted.
				let warning = null;
				if (row.enabled && !isEmptySticky(row)) {
					warning = await repost(client, row);
				} else if (client) {
					await sticky.refresh(client, row).catch(() => {});
				}
				return res.json(warning ? { ok: true, sticky: row, warning } : { ok: true, sticky: row });
			}

			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
