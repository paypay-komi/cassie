// AI-assisted: deleted/edited message logging engine.
//
// Evaluates each message against a guild's log destinations and posts a
// Components V2 message, re-uploading any preserved attachments from the
// pre-cache. Never fetches a deleted message (impossible) and never claims
// media was preserved when only metadata/link remains.
const {
	ContainerBuilder,
	TextDisplayBuilder,
	SeparatorBuilder,
	SectionBuilder,
	ThumbnailBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	FileBuilder,
	AttachmentBuilder,
	MessageFlags,
	AuditLogEvent,
} = require("discord.js");
const { getLogger } = require("./logger");
const ml = require("./messageLog");
const cache = require("./deletedMessageCache");

const log = getLogger("MsgLog");

function truncate(text, max) {
	const value = String(text || "");
	return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function defaultAvatar(authorId) {
	try {
		const index = Number(BigInt(authorId) % 5n);
		return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
	} catch {
		return null;
	}
}

function snapshotHasData(snapshot) {
	if (!snapshot) return false;
	return Boolean(
		(snapshot.content && snapshot.content.trim()) ||
			snapshot.attachments?.length ||
			snapshot.embeds?.length ||
			snapshot.stickers?.length ||
			snapshot.authorId,
	);
}

// Best-effort "who deleted this" via the audit log. Requires ViewAuditLog and
// only works for deletions performed by a moderator/bot (self-deletes have no
// entry). Returns an executor id or null.
async function resolveDeleter(client, guild, message, type) {
	try {
		if (!guild?.members?.me?.permissions?.has?.("ViewAuditLog")) return null;
		const logs = await guild.fetchAuditLogs({ type, limit: 6 });
		const now = Date.now();
		const entry = logs.entries.find((e) => {
			if (now - e.createdTimestamp > 15000) return false;
			if (type === AuditLogEvent.MessageDelete) {
				if (e.target?.id !== message.author?.id) return false;
				const channel = e.extra?.channel;
				if (channel?.id && channel.id !== message.channelId) return false;
			}
			return true;
		});
		return entry?.executorId || null;
	} catch {
		return null;
	}
}

// Build the Components V2 payload for a destination. Pure (no client) so it can
// be unit tested. Returns { components, flags, allowedMentions, fileRefs }.
function buildPayload(destination, ctx) {
	const { snapshot, kind = "delete", before = null, deletedBy = null } = ctx;
	const container = new ContainerBuilder();
	const fileRefs = [];

	// ---- header ----
	const header = [];
	if (destination.includeAuthor) {
		let author = snapshot.authorTag || "Unknown";
		if (destination.includeAuthorId && snapshot.authorId) {
			author += ` (<@${snapshot.authorId}>)`;
		}
		header.push(`**${author}**`);
	}
	if (destination.includeChannel && snapshot.channelId) {
		header.push(`in <#${snapshot.channelId}>`);
	}
	if (destination.includeTimestamp && snapshot.createdAt) {
		header.push(`<t:${Math.floor(snapshot.createdAt / 1000)}:F>`);
	}
	if (kind === "edit") header.push("· edited");
	else if (kind === "bulk") header.push("· bulk delete");
	else header.push("· deleted");
	if (deletedBy) {
		header.push(
			deletedBy === snapshot.authorId ? "by author" : `by <@${deletedBy}>`,
		);
	}
	const headerText = header.join(" ") || "Message";

	if (destination.includeAvatar && snapshot.authorId) {
		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(headerText))
			.setThumbnailAccessory(
				new ThumbnailBuilder().setURL(
					snapshot.authorAvatarUrl || defaultAvatar(snapshot.authorId),
				),
			);
		container.addSectionComponents(section);
	} else {
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(headerText),
		);
	}

	// ---- body text ----
	if (destination.includeText && snapshot.content?.trim()) {
		container.addSeparatorComponents(new SeparatorBuilder());
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(truncate(snapshot.content, 3800)),
		);
	}

	// ---- edit diff ----
	if (kind === "edit") {
		const beforeText = before?.content?.trim() || "(no text)";
		const afterText = snapshot.content?.trim() || "(no text)";
		container.addSeparatorComponents(new SeparatorBuilder());
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`**Before:** ${truncate(beforeText, 1500)}\n**After:** ${truncate(afterText, 1500)}`,
			),
		);
	}

	// ---- embeds ----
	if (destination.includeEmbeds && snapshot.embeds?.length) {
		const lines = snapshot.embeds
			.slice(0, 5)
			.map((e) => `• ${e.title || e.url || "embed"}`)
			.join("\n");
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`**Embeds (${snapshot.embeds.length}):**\n${lines}`,
			),
		);
	}

	// ---- stickers ----
	if (destination.includeStickers && snapshot.stickers?.length) {
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`**Stickers:** ${snapshot.stickers.map((s) => s.name).join(", ")}`,
			),
		);
	}

	// ---- jump link ----
	if (destination.includeLink && snapshot.guildId) {
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`[Jump to message](https://discord.com/channels/${snapshot.guildId}/${snapshot.channelId}/${snapshot.id})`,
			),
		);
	}

	// ---- attachments ----
	if (destination.includeAttachments && snapshot.attachments?.length) {
		const gallery = new MediaGalleryBuilder();
		let galleryCount = 0;
		const unpreserved = [];
		snapshot.attachments.forEach((attachment, index) => {
			if (attachment.spoiler && destination.spoilerMedia === "ignore") {
				unpreserved.push({ attachment, ignored: true });
				return;
			}
			if (attachment.cached && attachment.filePath) {
				const type = ml.classifyAttachment(attachment);
				const base = String(attachment.name || `file${index}`).replace(
					/[^\w.\-]+/g,
					"_",
				);
				const spoiler = destination.spoilerMedia === "hide" && attachment.spoiler;
				const name = `${spoiler ? "SPOILER_" : ""}${index}_${base}`.slice(0, 100);
				fileRefs.push({ path: attachment.filePath, name });
				if (type === "image" || type === "gif") {
					const item = new MediaGalleryItemBuilder().setURL(
						`attachment://${name}`,
					);
					if (spoiler && typeof item.setSpoiler === "function") {
						item.setSpoiler(true);
					}
					gallery.addItems(item);
					galleryCount += 1;
				} else {
					container.addFileComponents(
						new FileBuilder().setURL(`attachment://${name}`),
					);
				}
			} else {
				unpreserved.push({ attachment, ignored: false });
			}
		});
		if (galleryCount) container.addMediaGalleryComponents(gallery);
		if (unpreserved.length) {
			const lines = unpreserved
				.map(({ attachment, ignored }) =>
					ignored
						? `• ${attachment.name} (spoiler — not logged)`
						: `• [${attachment.name}](${attachment.url}) — **not preserved**`,
				)
				.join("\n");
			container.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(`**Attachments:**\n${lines}`),
			);
		}
	}

	container.setAccentColor(kind === "edit" ? 0xfee75c : 0xed4245);

	return {
		components: [container],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
		fileRefs,
	};
}

async function sendLog(client, destination, ctx) {
	try {
		const channel = await client.channels
			.fetch(destination.channelId)
			.catch(() => null);
		if (!channel?.isTextBased()) return false;
		const payload = buildPayload(destination, ctx);
		const files = payload.fileRefs.map(
			(ref) => new AttachmentBuilder(ref.path, { name: ref.name }),
		);
		delete payload.fileRefs;
		if (files.length) payload.files = files;
		await channel.send(payload);
		return true;
	} catch (err) {
		log.warn(`Log send failed (destination ${destination.id}): ${err.message}`);
		return false;
	}
}

async function handleDelete(client, message, { event = "delete", deletedBy } = {}) {
	try {
		if (!message?.guild) return;
		const guildId = message.guild.id;
		const { config, destinations } = await cache.loadGuild(client, guildId);
		if (!config?.enabled) return;
		const flag = event === "bulk" ? "logBulk" : "logDeletes";
		const targets = destinations.filter(
			(d) => d.enabled && d.channelId && d[flag],
		);
		if (!targets.length) return;

		let snapshot = cache.getSnapshot(message.id);
		if (!snapshot) snapshot = cache.snapshotFromMessage(message);
		if (!snapshotHasData(snapshot)) {
			cache.dropSnapshot(message.id);
			return;
		}

		let deleter = deletedBy;
		if (deleter === undefined) {
			deleter = config.attribution
				? await resolveDeleter(
						client,
						message.guild,
						message,
						AuditLogEvent.MessageDelete,
					)
				: null;
		}
		const isBotDeletion = Boolean(
			deleter && client.user && deleter === client.user.id,
		);
		const shape = ml.messageShape(snapshot);

		for (const destination of targets) {
			if (isBotDeletion && !destination.includeBot) continue;
			if (!ml.matchesDestination(shape, destination)) continue;
			await sendLog(client, destination, {
				kind: event === "bulk" ? "bulk" : "delete",
				snapshot,
				shape,
				deletedBy: deleter,
			});
		}
		cache.dropSnapshot(message.id);
	} catch (err) {
		log.warn(`handleDelete failed: ${err.message}`);
	}
}

function contentChanged(before, after) {
	if (!before) return true;
	if ((before.content || "") !== (after.content || "")) return true;
	if ((before.attachments?.length || 0) !== (after.attachments?.length || 0)) {
		return true;
	}
	if ((before.embeds?.length || 0) !== (after.embeds?.length || 0)) return true;
	return false;
}

async function handleUpdate(client, oldMessage, newMessage) {
	try {
		const guild = newMessage?.guild;
		if (!guild) return;
		const { config, destinations } = await cache.loadGuild(client, guild.id);
		if (!config?.enabled) return;
		const targets = destinations.filter(
			(d) => d.enabled && d.channelId && d.logEdits,
		);
		if (!targets.length) return;

		const before =
			cache.getSnapshot(newMessage.id) ||
			(oldMessage && !oldMessage.partial
				? cache.snapshotFromMessage(oldMessage)
				: null);
		const after = cache.snapshotFromMessage(newMessage);
		cache.putSnapshot(after);
		if (!contentChanged(before, after)) return;

		const isBot = Boolean(newMessage.author?.bot);
		const shape = ml.messageShape(after);

		for (const destination of targets) {
			if (isBot && !destination.includeBot) continue;
			if (!ml.matchesDestination(shape, destination)) continue;
			await sendLog(client, destination, {
				kind: "edit",
				snapshot: after,
				before,
				shape,
				deletedBy: newMessage.author?.id || null,
			});
		}
	} catch (err) {
		log.warn(`handleUpdate failed: ${err.message}`);
	}
}

async function handleBulk(client, messages, channel) {
	try {
		const guild = channel?.guild;
		if (!guild) return;
		const { config } = await cache.loadGuild(client, guild.id);
		let deletedBy;
		if (config?.attribution) {
			deletedBy = await resolveDeleter(
				client,
				guild,
				{ author: { id: null }, channelId: channel.id },
				AuditLogEvent.MessageBulkDelete,
			);
		}
		const list = messages?.values ? [...messages.values()] : [...(messages || [])];
		for (const message of list) {
			await handleDelete(client, message, { event: "bulk", deletedBy });
		}
	} catch (err) {
		log.warn(`handleBulk failed: ${err.message}`);
	}
}

// Send a sample log to a destination (dashboard "Send test").
async function sendTest(client, destination) {
	const snapshot = {
		id: "0",
		guildId: destination.guildId,
		channelId: destination.channelId,
		authorId: client.user?.id || null,
		authorTag: "Cassie (test)",
		authorAvatarUrl:
			typeof client.user?.displayAvatarURL === "function"
				? client.user.displayAvatarURL({ size: 128 })
				: null,
		authorBot: true,
		content:
			"This is a test message from the deleted-message logging system. Delete a real message to see it logged here.",
		createdAt: Date.now(),
		attachments: [],
		embeds: [],
		stickers: [],
	};
	return sendLog(client, destination, {
		kind: "delete",
		snapshot,
		shape: ml.messageShape(snapshot),
		deletedBy: null,
	});
}

module.exports = {
	buildPayload,
	snapshotHasData,
	resolveDeleter,
	sendLog,
	sendTest,
	handleDelete,
	handleUpdate,
	handleBulk,
};
