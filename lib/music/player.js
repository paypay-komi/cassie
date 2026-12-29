"use strict";

const {
	joinVoiceChannel,
	createAudioPlayer,
	createAudioResource,
	AudioPlayerStatus,
	VoiceConnectionStatus,
	entersState,
	StreamType,
	NoSubscriberBehavior,
} = require("@discordjs/voice");
const { ChannelType, PermissionsBitField } = require("discord.js");
const { getLogger } = require("../logger");
const { MusicQueue } = require("./queue");
const { resolveTrack, streamTrack } = require("./resolve");
const { ensureFfmpegEnv } = require("./ffmpeg");
const { formatNowPlaying } = require("./format");

const log = getLogger("MusicPlayer");

// guildId → GuildPlayer. Each shard process owns its own guilds, so an
// in-memory map is enough; a guild never lives on two shards at once.
const players = new Map();

const IDLE_LEAVE_MS = 60_000;
const EMPTY_LEAVE_MS = 30_000;
const DEFAULT_VOLUME = 80;
const { loadMusicConfig } = require("./config");

class GuildPlayer {
	constructor(guildId) {
		this.guildId = guildId;
		this.queue = new MusicQueue();
		this.connection = null;
		this.audioPlayer = createAudioPlayer({
			behaviors: { noSubscriber: NoSubscriberBehavior.Play },
		});
		this.voiceChannelId = null;
		this.textChannelId = null;
		this.volume = DEFAULT_VOLUME;
		this.loop = "off";
		this.idleLeaveMs = IDLE_LEAVE_MS;
		this.emptyLeaveMs = EMPTY_LEAVE_MS;
		this.announceTracks = true;
		this.paused = false;
		this.resource = null;
		this.streamProcess = null;
		this.idleTimer = null;
		this.emptyTimer = null;
		this.starting = false;
		this.skipping = false;
		this.destroyed = false;
		this.hasStarted = false;
		this.client = null;

		this.audioPlayer.on(AudioPlayerStatus.Idle, () => {
			if (this.destroyed || !this.hasStarted) return;
			this.onTrackEnd().catch((err) => log.error("Track end failed:", err));
		});
		this.audioPlayer.on("error", (err) => {
			if (this.destroyed) return;
			log.error("Audio player error:", err);
			this.announce(`Playback failed for **${this.queue.current?.title || "that track"}**. Skipping it.`);
			this.onTrackEnd({ failed: true }).catch((error) =>
				log.error("Recovery after playback error failed:", error),
			);
		});
	}

	announce(text) {
		if (!this.client || !this.textChannelId) return;
		const channel = this.client.channels.cache.get(this.textChannelId);
		if (!channel || !channel.isTextBased()) return;
		const { buildMessage } = require("../v2Reply");
		channel.send(buildMessage(text)).catch(() => {});
	}

	clearTimers() {
		if (this.idleTimer) clearTimeout(this.idleTimer);
		if (this.emptyTimer) clearTimeout(this.emptyTimer);
		this.idleTimer = null;
		this.emptyTimer = null;
	}

	killStream() {
		if (this.streamProcess) {
			try {
				this.streamProcess.stdout?.destroy();
			} catch {
				/* already gone */
			}
			try {
				if (!this.streamProcess.killed) this.streamProcess.kill("SIGKILL");
			} catch {
				/* already gone */
			}
		}
		this.streamProcess = null;
	}

	async connect(voiceChannel) {
		ensureFfmpegEnv();
		this.voiceChannelId = voiceChannel.id;
		this.connection = joinVoiceChannel({
			channelId: voiceChannel.id,
			guildId: voiceChannel.guild.id,
			adapterCreator: voiceChannel.guild.voiceAdapterCreator,
			selfDeaf: true,
		});
		this.connection.subscribe(this.audioPlayer);
		this.connection.on(VoiceConnectionStatus.Disconnected, async () => {
			try {
				await Promise.race([
					entersState(this.connection, VoiceConnectionStatus.Signalling, 5_000),
					entersState(this.connection, VoiceConnectionStatus.Connecting, 5_000),
				]);
			} catch {
				this.destroy();
			}
		});
		await entersState(this.connection, VoiceConnectionStatus.Ready, 20_000);
	}

	async playCurrent({ announce = true } = {}) {
		const track = this.queue.current;
		if (!track) {
			this.scheduleIdleLeave();
			return;
		}

		this.clearTimers();
		this.killStream();
		this.starting = true;
		try {
			const streamed = await streamTrack(track);
			this.streamProcess = streamed.process;
			const resource = createAudioResource(streamed.input, {
				inlineVolume: true,
				inputType: StreamType.Arbitrary,
				metadata: track,
			});
			if (resource.volume) {
				resource.volume.setVolume(this.volume / 100);
			}
			this.resource = resource;
			this.paused = false;
			this.hasStarted = true;
			// Allow Idle/error handlers to advance if the stream dies immediately.
			this.starting = false;
			this.audioPlayer.play(resource);
			if (announce) this.announce(formatNowPlaying(this));
		} catch (err) {
			this.starting = false;
			log.error("Failed to start track:", err);
			this.announce(`Playback failed for **${track.title}**. Skipping it.`);
			await this.onTrackEnd({ failed: true });
		}
	}

	async onTrackEnd({ failed = false } = {}) {
		if (this.starting) return;
		this.killStream();
		const skipped = failed || this.skipping;
		this.skipping = false;
		const next = this.queue.advance({
			loop: failed ? "off" : this.loop,
			skipped,
		});
		if (!next) {
			this.announce("Queue finished.");
			this.scheduleIdleLeave();
			return;
		}
		await this.playCurrent({ announce: this.announceTracks });
	}

	// Apply the server's saved music settings. Volume and loop are only
	// taken when the session starts so live changes are kept.
	applyConfig(config, { fresh = false } = {}) {
		if (fresh) {
			this.volume = config.defaultVolume;
			this.loop = config.defaultLoop;
		}
		this.queue.limit = config.maxQueue;
		this.idleLeaveMs = config.idleLeaveSec * 1000;
		this.emptyLeaveMs = config.emptyLeaveSec * 1000;
		this.announceTracks = config.announceTracks;
	}

	scheduleIdleLeave() {
		this.clearTimers();
		this.idleTimer = setTimeout(() => {
			this.announce("Leaving the voice channel because nothing is playing.");
			this.destroy();
		}, this.idleLeaveMs);
	}

	scheduleEmptyLeave() {
		if (this.emptyTimer) return;
		this.emptyTimer = setTimeout(() => {
			this.announce("Leaving the voice channel because nobody else is here.");
			this.destroy();
		}, this.emptyLeaveMs);
	}

	cancelEmptyLeave() {
		if (this.emptyTimer) clearTimeout(this.emptyTimer);
		this.emptyTimer = null;
	}

	async enqueueAndMaybeStart(track) {
		const idle = !this.queue.current;
		if (idle) {
			this.queue.current = track;
			await this.playCurrent({ announce: false });
			return { started: true, position: 0, track };
		}
		const result = this.queue.enqueue(track);
		return { started: false, ...result };
	}

	skip() {
		if (!this.queue.current) return { error: "nothing" };
		const skipped = this.queue.current;
		this.skipping = true;
		this.killStream();
		this.audioPlayer.stop(true);
		return { skipped };
	}

	pause() {
		if (!this.queue.current) return { error: "nothing" };
		if (this.paused) return { error: "already_paused" };
		const ok = this.audioPlayer.pause();
		if (!ok) return { error: "nothing" };
		this.paused = true;
		return { ok: true };
	}

	resume() {
		if (!this.queue.current) return { error: "nothing" };
		if (!this.paused) return { error: "not_paused" };
		const ok = this.audioPlayer.unpause();
		if (!ok) return { error: "nothing" };
		this.paused = false;
		return { ok: true };
	}

	setVolume(level) {
		this.volume = level;
		if (this.resource?.volume) {
			this.resource.volume.setVolume(level / 100);
		}
	}

	stopAndLeave() {
		this.destroy();
	}

	destroy() {
		this.destroyed = true;
		this.clearTimers();
		this.killStream();
		try {
			this.audioPlayer.stop(true);
		} catch {
			/* ignore */
		}
		try {
			this.connection?.destroy();
		} catch {
			/* ignore */
		}
		this.connection = null;
		this.queue = new MusicQueue();
		this.resource = null;
		this.paused = false;
		players.delete(this.guildId);
	}
}

function getPlayer(guildId) {
	return players.get(guildId) || null;
}

function getOrCreatePlayer(guildId) {
	let player = players.get(guildId);
	if (!player) {
		player = new GuildPlayer(guildId);
		players.set(guildId, player);
	}
	return player;
}

function memberVoiceChannel(message) {
	return message.member?.voice?.channel || null;
}

function botVoiceChannel(message) {
	const me = message.guild?.members?.me;
	return me?.voice?.channel || null;
}

function voicePermissionError(voiceChannel, me) {
	const perms = voiceChannel.permissionsFor(me);
	if (!perms) return "I can't see that voice channel.";
	const missing = [];
	if (!perms.has(PermissionsBitField.Flags.ViewChannel)) missing.push("View Channel");
	if (!perms.has(PermissionsBitField.Flags.Connect)) missing.push("Connect");
	if (!perms.has(PermissionsBitField.Flags.Speak)) missing.push("Speak");
	if (!missing.length) return null;
	return `I need **${missing.join("**, **")}** in ${voiceChannel} to play music.`;
}

/**
 * Shared checks for music commands that need the caller in a voice channel.
 * Control commands also require the caller to be in the same channel as Cassie.
 */
async function requireSession(message, { join = false, control = false, view = false } = {}) {
	if (!message.guild) {
		return { error: "Music commands only work in a server." };
	}

	const voiceChannel = memberVoiceChannel(message);
	if (!voiceChannel) {
		return { error: "Join a voice channel first." };
	}

	if (
		voiceChannel.type !== ChannelType.GuildVoice &&
		voiceChannel.type !== ChannelType.GuildStageVoice
	) {
		return { error: "Join a regular voice channel first." };
	}

	const me = message.guild.members.me || (await message.guild.members.fetchMe());
	const permError = voicePermissionError(voiceChannel, me);
	if (permError) return { error: permError };

	const player = getPlayer(message.guild.id);
	const botChannel = botVoiceChannel(message);

	if (botChannel && botChannel.id !== voiceChannel.id) {
		return {
			error: `I'm already in ${botChannel}. Join that channel to use music controls.`,
		};
	}

	if (control && !player) {
		return { error: "Nothing is playing." };
	}

	const config = await loadMusicConfig(message.client?.db?.prisma, message.guild.id);
	if (control && !view && config.djRoleId && message.guild.roles.cache.has(config.djRoleId)) {
		const member = message.member;
		const allowed =
			member.roles.cache.has(config.djRoleId) ||
			member.permissions.has(PermissionsBitField.Flags.ManageGuild);
		if (!allowed) {
			return { error: `Only members with <@&${config.djRoleId}> can control playback here.` };
		}
	}

	if (join) {
		const fresh = !player;
		const session = getOrCreatePlayer(message.guild.id);
		session.applyConfig(config, { fresh });
		session.client = message.client;
		session.textChannelId = message.channelId;
		if (!session.connection || session.voiceChannelId !== voiceChannel.id) {
			try {
				await session.connect(voiceChannel);
			} catch (err) {
				log.error("Failed to join voice:", err);
				session.destroy();
				return { error: "I couldn't join your voice channel. Try again in a moment." };
			}
		}
		return { player: session, voiceChannel };
	}

	if (!player) {
		return { error: "Nothing is playing." };
	}

	player.client = message.client;
	player.textChannelId = message.channelId;
	return { player, voiceChannel };
}

async function handleVoiceState(client, oldState, newState) {
	const guildId = newState.guild?.id || oldState.guild?.id;
	if (!guildId) return;
	const player = getPlayer(guildId);
	if (!player) return;

	const botId = client.user?.id;
	const memberId = newState.id || oldState.id;

	if (memberId === botId) {
		if (!newState.channelId) {
			player.destroy();
			return;
		}
		player.voiceChannelId = newState.channelId;
		return;
	}

	const channelId = player.voiceChannelId;
	if (!channelId) return;
	const channel =
		newState.guild?.channels.cache.get(channelId) ||
		oldState.guild?.channels.cache.get(channelId);
	if (!channel) return;

	const humans = channel.members.filter((member) => !member.user.bot);
	if (humans.size === 0) player.scheduleEmptyLeave();
	else player.cancelEmptyLeave();
}

module.exports = {
	players,
	getPlayer,
	getOrCreatePlayer,
	requireSession,
	resolveTrack,
	handleVoiceState,
	DEFAULT_VOLUME,
};
