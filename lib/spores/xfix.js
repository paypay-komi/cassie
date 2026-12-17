"use strict";
/**
 * Spore 1: x-link fix.
 *
 * In a configured media channel, a plain x.com / twitter.com status link is
 * replaced by a bot repost using an embed-friendly host (fixupx.com by
 * default), crediting the poster. The poster gets an "undo" button that
 * deletes the repost.
 */
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionFlagsBits: P,
} = require("discord.js");
const { hasPlainXLink, rewriteXLinks, X_STATUS_RE } = require("./links");

const UNDO_PREFIX = "spore:undo:";
const MAX = 2000;

/** Channels where the fix runs: config + whatever mods toggled on. */
async function isXfixChannel(message, ctx) {
	const cfg = ctx.config.xfix;
	if (cfg.allowEverywhere) return true;
	const id = message.channelId;
	// threads inherit their parent channel's setting
	const parent = message.channel?.parentId;
	// store calls may be sync (JSON file) or async (database), so always await
	const ids = [...cfg.channels, ...(await ctx.store.getXfixChannels(message.guildId))];
	return ids.includes(id) || (parent && ids.includes(parent));
}

function undoRow(authorId) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`${UNDO_PREFIX}${authorId}`)
			.setLabel("undo")
			.setEmoji("↩️")
			.setStyle(ButtonStyle.Secondary),
	);
}

/** Build the repost text and keep it under Discord's 2000 char limit. */
function buildRepost(authorId, rewritten, fixedLinks) {
	const head = `posted by <@${authorId}>:\n`;
	if (head.length + rewritten.length <= MAX) return head + rewritten;
	return (head + fixedLinks.join("\n")).slice(0, MAX);
}

/** @param {import("discord.js").Message} message */
async function handleXfixMessage(message, ctx) {
	const cfg = ctx.config.xfix;
	if (!cfg.enabled) return;
	if (!message.guild || message.author?.bot || message.webhookId || message.system) return;
	if (!message.content || !hasPlainXLink(message.content)) return;
	if (!(await isXfixChannel(message, ctx))) return;

	const me = message.guild.members.me;
	const perms = message.channel.permissionsFor?.(me);
	if (!perms?.has(P.SendMessages)) return;

	const { text: rewritten } = rewriteXLinks(message.content, cfg.host);
	const fixedLinks = rewriteXLinks(
		(message.content.match(X_STATUS_RE) || []).join("\n"),
		cfg.host,
	).text.split("\n");

	// Only delete when we are allowed to AND nothing would be lost
	// (attachments / stickers cannot be re-uploaded by us).
	const canDelete =
		perms.has(P.ManageMessages) && !message.attachments?.size && !message.stickers?.size;

	if (!canDelete) {
		// Graceful fallback: leave the original, reply with just the fixed links.
		await message
			.reply({
				content: fixedLinks.join("\n").slice(0, MAX),
				allowedMentions: { parse: [], repliedUser: false },
			})
			.catch((e) => ctx.log.warn?.(`xfix fallback reply failed: ${e.message}`));
		return;
	}

	const payload = {
		content: buildRepost(message.author.id, rewritten, fixedLinks),
		components: [undoRow(message.author.id)],
		allowedMentions: { parse: [] }, // credit shows, nobody gets pinged
	};
	// keep reply threading if the original was a reply
	if (message.reference?.messageId) {
		payload.reply = { messageReference: message.reference.messageId, failIfNotExists: false };
	}

	try {
		await message.channel.send(payload);
	} catch (e) {
		ctx.log.warn?.(`xfix repost failed, leaving original: ${e.message}`);
		return; // nothing posted, so do NOT delete the original
	}
	await message.delete().catch((e) => ctx.log.warn?.(`xfix delete failed: ${e.message}`));
}

/** Undo button: only the original poster may delete the repost. */
async function handleUndo(interaction) {
	const ownerId = interaction.customId.slice(UNDO_PREFIX.length);
	if (interaction.user.id !== ownerId) {
		return interaction.reply({ content: "only the original poster can undo this", ephemeral: true });
	}
	await interaction.deferUpdate();
	await interaction.message.delete().catch(() => {});
}

module.exports = { handleXfixMessage, handleUndo, UNDO_PREFIX, buildRepost };
