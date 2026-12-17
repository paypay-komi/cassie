"use strict";
/**
 * Message + unsprout-button handling for sporelink.
 *
 * Gurai-style: leave the original post, suppress its embeds when we have
 * Manage Messages, and reply with the clearer links plus an unsprout button.
 */
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionFlagsBits: P,
} = require("discord.js");
const { extractFixedLinks } = require("./links");
const { isAllowedChannel, parseAllowedIds } = require("./channels");

const UNSPROUT_PREFIX = "sporelink:unsprout:";
const MAX = 2000;
const SUPPRESS_RETRY_MS = 2000;

function allowedIdsFromEnv() {
	return parseAllowedIds(process.env.ALLOWED_CHANNEL_IDS);
}

function unsproutRow(authorId, sourceMessageId) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`${UNSPROUT_PREFIX}${authorId}:${sourceMessageId}`)
			.setLabel("unsprout")
			.setEmoji("🍄")
			.setStyle(ButtonStyle.Secondary),
	);
}

function parseUnsproutId(customId) {
	if (!customId || !customId.startsWith(UNSPROUT_PREFIX)) return null;
	const rest = customId.slice(UNSPROUT_PREFIX.length);
	const colon = rest.indexOf(":");
	if (colon <= 0) return null;
	return { authorId: rest.slice(0, colon), sourceMessageId: rest.slice(colon + 1) };
}

function canManage(memberPerms) {
	return Boolean(memberPerms && memberPerms.has(P.ManageMessages));
}

function suppressWithRetry(message, log) {
	const tryOnce = () =>
		message.suppressEmbeds(true).catch((e) => {
			log?.warn?.(`suppress failed: ${e.message}`);
		});
	tryOnce();
	// Discord often attaches embeds a moment after the message-create event.
	setTimeout(tryOnce, SUPPRESS_RETRY_MS);
}

/** @param {import("discord.js").Message} message */
async function handleMessage(message, { log, allowedIds } = {}) {
	if (!message.guild || message.system) return;
	if (message.author?.bot && !message.webhookId) return; // let relay webhooks through, skip real bots
	if (!message.content) return;
	const ids = allowedIds || allowedIdsFromEnv();
	if (!isAllowedChannel(message.channel, ids)) return;

	const fixes = extractFixedLinks(message.content);
	if (!fixes.length) return;

	const me = message.guild.members.me;
	const perms = message.channel.permissionsFor?.(me);
	if (!perms?.has(P.SendMessages)) return;

	const content = fixes.join("\n").slice(0, MAX);
	try {
		await message.reply({
			content,
			components: [unsproutRow(message.author.id, message.id)],
			allowedMentions: { parse: [], repliedUser: false },
		});
	} catch (e) {
		log?.warn?.(`reply failed: ${e.message}`);
		return;
	}

	if (canManage(perms)) suppressWithRetry(message, log);
}

/**
 * unsprout: original poster or a member with Manage Messages may delete
 * the sprout and (when possible) restore the original embeds.
 * @param {import("discord.js").ButtonInteraction} interaction
 */
async function handleUnsprout(interaction, { log } = {}) {
	const parsed = parseUnsproutId(interaction.customId);
	if (!parsed) return;

	const isOwner = interaction.user.id === parsed.authorId;
	const isMod = Boolean(interaction.memberPermissions?.has(P.ManageMessages));
	if (!isOwner && !isMod) {
		return interaction.reply({
			content: "only the sprouter or a mod can unsprout this",
			ephemeral: true,
		});
	}

	await interaction.deferUpdate().catch(() => {});

	if (parsed.sourceMessageId && interaction.channel) {
		try {
			const src = await interaction.channel.messages.fetch(parsed.sourceMessageId);
			if (src) await src.suppressEmbeds(false).catch(() => {});
		} catch (e) {
			log?.warn?.(`unsprout restore skipped: ${e.message}`);
		}
	}
	await interaction.message.delete().catch(() => {});
}

function isUnsproutId(customId) {
	return Boolean(customId && customId.startsWith(UNSPROUT_PREFIX));
}

module.exports = {
	UNSPROUT_PREFIX,
	SUPPRESS_RETRY_MS,
	unsproutRow,
	parseUnsproutId,
	isUnsproutId,
	handleMessage,
	handleUnsprout,
	allowedIdsFromEnv,
};
