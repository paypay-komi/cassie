"use strict";
/**
 * Spore 2: emote echo.
 *
 * When a message is (or contains) an emote mapped to an action (hug/pat/...),
 * the bot replies with a small "echo" button. Tapping it turns that reply into
 * the very same emote. Nothing fires on its own, the button expires after
 * `ttlSeconds`, and each user has a light cooldown.
 */
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionFlagsBits: P,
} = require("discord.js");
const {
	buildTriggerIndex, findEmote, emoteText, encodeEmote, decodeEmote, buttonEmoji,
} = require("./emotes");

const ECHO_PREFIX = "spore:echo:";

function makeEchoState(config) {
	return {
		index: buildTriggerIndex(config.echo.actions),
		cooldowns: new Map(), // key -> timestamp
		pending: new Map(), // promptId -> expiry timer
	};
}

/** true if `key` is still cooling down; otherwise starts the cooldown. */
function onCooldown(state, key, seconds) {
	const now = Date.now();
	const until = state.cooldowns.get(key) ?? 0;
	if (until > now) return true;
	state.cooldowns.set(key, now + seconds * 1000);
	// keep the map small
	if (state.cooldowns.size > 500) {
		for (const [k, t] of state.cooldowns) if (t < now) state.cooldowns.delete(k);
	}
	return false;
}

/** @param {import("discord.js").Message} message */
async function handleEchoMessage(message, ctx) {
	const cfg = ctx.config.echo;
	if (!cfg.enabled) return;
	if (!message.guild || message.author?.bot || message.webhookId || message.system) return;
	if (cfg.channels.length && !cfg.channels.includes(message.channelId)) return;

	const found = findEmote(message.content, ctx.echo.index);
	if (!found) return;

	const perms = message.channel.permissionsFor?.(message.guild.members.me);
	if (!perms?.has(P.SendMessages)) return;
	// light throttle so someone spamming emotes does not spawn a wall of buttons
	if (onCooldown(ctx.echo, `p:${message.author.id}`, cfg.cooldownSeconds)) return;

	const button = new ButtonBuilder()
		.setCustomId(`${ECHO_PREFIX}${encodeEmote(found)}`)
		.setLabel("echo")
		.setEmoji(buttonEmoji(found))
		.setStyle(ButtonStyle.Secondary);

	let prompt;
	try {
		prompt = await message.reply({
			components: [new ActionRowBuilder().addComponents(button)],
			allowedMentions: { parse: [], repliedUser: false },
		});
	} catch (e) {
		ctx.log.warn?.(`echo prompt failed: ${e.message}`);
		return;
	}

	// expire: remove the unused prompt after the ttl (lost on restart; the
	// press handler re-checks the age, so stale buttons still die safely)
	const timer = setTimeout(() => {
		ctx.echo.pending.delete(prompt.id);
		prompt.delete().catch(() => {});
	}, cfg.ttlSeconds * 1000);
	timer.unref?.();
	ctx.echo.pending.set(prompt.id, timer);
}

async function handleEchoPress(interaction, ctx) {
	const cfg = ctx.config.echo;
	const emote = decodeEmote(interaction.customId.slice(ECHO_PREFIX.length));
	const clear = () => {
		const t = ctx.echo.pending.get(interaction.message.id);
		if (t) clearTimeout(t);
		ctx.echo.pending.delete(interaction.message.id);
	};

	const age = Date.now() - interaction.message.createdTimestamp;
	if (!emote || age > cfg.ttlSeconds * 1000) {
		clear();
		await interaction
			.reply({ content: "that echo expired", ephemeral: true })
			.catch(() => {});
		await interaction.message.delete().catch(() => {});
		return;
	}
	if (onCooldown(ctx.echo, `e:${interaction.user.id}`, cfg.cooldownSeconds)) {
		return interaction.reply({ content: "easy, give it a sec", ephemeral: true });
	}
	clear();
	// One API call: the prompt message itself becomes the echoed emote.
	await interaction.update({
		content: emoteText(emote),
		components: [],
		allowedMentions: { parse: [] },
	});
}

module.exports = { handleEchoMessage, handleEchoPress, makeEchoState, ECHO_PREFIX };
