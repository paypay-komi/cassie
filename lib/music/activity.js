"use strict";

const { ActionRowBuilder, ApplicationFlags, ButtonBuilder, ButtonStyle, PermissionsBitField } = require("discord.js");
const { getLogger } = require("../logger");
const { buildMessage } = require("../v2Reply");

const log = getLogger("MusicActivity");

const WATCH_BUTTON = "music:watch";
const REFRESH_MS = 5 * 60_000;
let refreshedAt = Date.now();

function disabledByEnv() {
	return /^(0|false|off|no)$/i.test(process.env.MUSIC_ACTIVITY || "");
}

/** Whether this app has Activities turned on in the Developer Portal. */
function activityEnabled(client) {
	if (disabledByEnv()) return false;
	const app = client?.application;
	if (!app) return false;
	// Pick up a change made in the Developer Portal without a restart.
	if (Date.now() - refreshedAt > REFRESH_MS && typeof app.fetch === "function") {
		refreshedAt = Date.now();
		app.fetch().catch(() => {});
	}
	return Boolean(app.flags?.has?.(ApplicationFlags.Embedded));
}

/** The web server runs on shard 0, so only guilds there can stream video. */
function servedHere(client) {
	const ids = client?.shard?.ids;
	return !ids?.length || ids.includes(0);
}

function activityAvailable(client) {
	return activityEnabled(client) && servedHere(client);
}

function canUseActivities(interaction) {
	const perms = interaction.memberPermissions;
	return !perms || perms.has(PermissionsBitField.Flags.UseEmbeddedActivities);
}

function watchRow() {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder().setCustomId(WATCH_BUTTON).setLabel("Watch video").setEmoji("📺").setStyle(ButtonStyle.Primary),
	);
}

/** A message with a Watch video button when the Activity is available. */
function withWatchButton(client, text, color, track = null) {
	const message = buildMessage(text, color);
	const silent = track && require("./video").audioOnly(track);
	if (activityAvailable(client) && !silent) message.components[0].addActionRowComponents(watchRow());
	return message;
}

/** Answer an interaction by opening the Activity. Returns false if Discord refused. */
async function launch(interaction) {
	try {
		await interaction.launchActivity();
	} catch (err) {
		log.warn("Could not launch the music Activity:", err?.message || err);
		return false;
	}
	const player = require("./player").getPlayer(interaction.guildId);
	// Start encoding now so the picture is closer to ready when the page loads.
	if (player?.queue.current) require("./video").watch(player);
	else {
		// /music play opened the Activity before Cassie joined voice.
		clearPlayError(interaction.guildId);
		starting.set(interaction.guildId, Date.now());
	}
	return true;
}

// Guilds whose /music play opened the Activity and is still starting.
const starting = new Map();

function finishStart(guildId) {
	starting.delete(guildId);
}

function isStarting(guildId) {
	const at = starting.get(guildId);
	return Boolean(at) && Date.now() - at < 60_000;
}

// The latest play error per guild, shown in an Activity that opened too early.
const playErrors = new Map();

function notePlayError(guildId, text) {
	const clean = String(text || "").replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").slice(0, 300);
	playErrors.set(guildId, { text: clean, at: Date.now() });
}

function clearPlayError(guildId) {
	playErrors.delete(guildId);
}

function recentPlayError(guildId) {
	const entry = playErrors.get(guildId);
	return entry && Date.now() - entry.at < 60_000 ? entry.text : null;
}

/**
 * Whether a slash command may open the Activity straight away. Discord only
 * allows that as the first response, so this runs before any lookup.
 */
function canLaunchFor(interaction, { starting }) {
	if (!interaction.guild || !activityAvailable(interaction.client) || !canUseActivities(interaction)) return false;
	const { getPlayer, voicePermissionError } = require("./player");
	const voice = interaction.member?.voice?.channel;
	const me = interaction.guild.members?.me;
	if (!voice || !me || voicePermissionError(voice, me)) return false;
	if (me.voice?.channelId && me.voice.channelId !== voice.id) return false;
	const player = getPlayer(interaction.guildId);
	const busy = Boolean(player && (player.queue.current || player.loading));
	if (starting) return !busy;
	return Boolean(player?.queue.current) && !require("./video").audioOnly(player.queue.current);
}

module.exports = { finishStart, isStarting, notePlayError, clearPlayError, recentPlayError, canLaunchFor, WATCH_BUTTON, activityEnabled, activityAvailable, servedHere, canUseActivities, withWatchButton, launch };
