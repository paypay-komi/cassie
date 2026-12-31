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
const { resolveQuery, resolveTrack, resolvePending, streamTrack } = require("./resolve");
const { killTree } = require("./ytdlp");
const { ensureFfmpegEnv } = require("./ffmpeg");
const { formatNowPlaying } = require("./format");
const { loadMusicConfig } = require("./config");
const { DEFAULT_SPEED, validSpeed, needsFilter, filterAudio } = require("./tempo");
const sessionStore = require("./sessionStore");

const log = getLogger("MusicPlayer");

// guildId → GuildPlayer. Each shard process owns its own guilds, so an
// in-memory map is enough; a guild never lives on two shards at once.
const players = new Map();

const IDLE_LEAVE_MS = 60_000;
const EMPTY_LEAVE_MS = 30_000;
const DEFAULT_VOLUME = 80;
const MAX_FAILURES = 5;
const POSITION_SAVE_MS = 2_000;

// Set while the process is exiting so a restart keeps the saved queue.
let shuttingDown = false;
let shutdownHooked = false;

class GuildPlayer {
	constructor(guildId) {
		this.guildId = guildId;
		// Distinguishes this session from earlier ones in the same guild.
		this.sessionId = require("crypto").randomBytes(6).toString("hex");
		this.queue = new MusicQueue();
		this.connection = null;
		this.audioPlayer = createAudioPlayer({
			behaviors: { noSubscriber: NoSubscriberBehavior.Play },
		});
		this.voiceChannelId = null;
		this.textChannelId = null;
		this.volume = DEFAULT_VOLUME;
		this.speed = DEFAULT_SPEED;
		this.seekBase = 0;
		this.loop = "off";
		this.filterProcess = null;
		this.retuning = false;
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
		this.generation = 0;
		this.destroyed = false;
		this.hasStarted = false;
		this.client = null;
		this.failures = 0;
		this.loading = 0;
		this.persistTimer = null;
		this.persistChain = Promise.resolve();
		this.restoring = false;
		this.forgetSaved = false;
		this.bindQueue();

		this.audioPlayer.on(AudioPlayerStatus.Idle, () => {
			if (this.destroyed || !this.hasStarted) return;
			// A speed change restarts the current stream; that idle must not skip ahead.
			if (this.starting || this.retuning) return;
			if (this.audioPlayer.state.status !== AudioPlayerStatus.Idle) return;
			let failed = this.failed;
			this.failed = false;
			// A source that dies before producing audio ends silently.
			if (!failed && !this.skipping && this.resource && this.resource.playbackDuration === 0) {
				failed = true;
				this.announce(`Playback failed for **${this.queue.current?.title || "that track"}**. Skipping it.`);
			}
			this.onTrackEnd({ failed }).catch((err) => log.error("Track end failed:", err));
		});
		this.audioPlayer.on("error", (err) => {
			if (this.destroyed || this.retuning) return;
			log.error("Audio player error:", err);
			this.announce(`Playback failed for **${this.queue.current?.title || "that track"}**. Skipping it.`);
			// The player goes idle right after this, which advances the queue once.
			this.failed = true;
		});
	}

	announce(text, { watch = false } = {}) {
		if (!this.client || !this.textChannelId) return;
		const channel = this.client.channels.cache.get(this.textChannelId);
		if (!channel || !channel.isTextBased()) return;
		const { buildMessage } = require("../v2Reply");
		const message = watch ? require("./activity").withWatchButton(this.client, text, undefined, this.queue.current) : buildMessage(text);
		channel.send(message).catch(() => {});
	}

	clearTimers() {
		if (this.idleTimer) clearTimeout(this.idleTimer);
		if (this.emptyTimer) clearTimeout(this.emptyTimer);
		this.idleTimer = null;
		this.emptyTimer = null;
	}

	killStream() {
		if (this.filterProcess) {
			try {
				this.filterProcess.stdout?.destroy();
			} catch {
				/* already gone */
			}
			this.filterProcess.cleanup?.();
			this.filterProcess = null;
		}
		if (this.streamProcess) {
			try {
				this.streamProcess.stdout?.destroy();
			} catch {
				/* already gone */
			}
			killTree(this.streamProcess);
			this.streamProcess.cleanup?.();
		}
		this.streamProcess = null;
	}

	/** Seconds of the current song that have already been played, at any speed. */
	sourcePosition() {
		if (!this.queue.current) return 0;
		if (this.starting) return this.seekBase || 0;
		const played = (this.resource?.playbackDuration || 0) / 1000;
		return (this.seekBase || 0) + played * (this.speed || DEFAULT_SPEED);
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
				// Keep the saved queue: a dropped voice socket is how a restart looks
				// from inside the player, and wiping here would empty the playlist.
				this.destroy({ keepSaved: true });
			}
		});
		await entersState(this.connection, VoiceConnectionStatus.Ready, 20_000);
	}

	async playCurrent({ announce = true, seek = 0 } = {}) {
		let track = this.queue.current;
		if (!track) {
			this.scheduleIdleLeave();
			return false;
		}

		this.clearTimers();
		this.killStream();
		this.starting = true;
		this.seekBase = seek;
		const generation = ++this.generation;
		// True once a skip, stop, or newer track has replaced this start.
		const stale = () => this.destroyed || generation !== this.generation;
		try {
			if (track.pending) {
				track = await resolvePending(track);
				if (stale()) return false;
				this.queue.current = track;
			}
			const streamed = await streamTrack(track);
			if (stale()) {
				if (streamed.process) killTree(streamed.process);
				else streamed.input.destroy?.();
				return false;
			}
			this.streamProcess = streamed.process;
			let input = streamed.input;
			if (needsFilter({ speed: this.speed, seek })) {
				const filtered = filterAudio(streamed.input, { speed: this.speed, seek });
				input = filtered.input;
				this.filterProcess = filtered.process;
			}
			const resource = createAudioResource(input, {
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
			this.startPositionSaves();
			this.persistSoon();
			if (announce) this.announce(formatNowPlaying(this), { watch: true });
			return true;
		} catch (err) {
			if (stale()) return false;
			this.starting = false;
			log.error("Failed to start track:", err);
			if (!announce && !this.queue.size) {
				// The play command reports this failure itself.
				this.queue.current = null;
				this.killStream();
				this.scheduleIdleLeave();
				return false;
			}
			this.announce(err.detail ? `${err.detail} Skipping it.` : `Playback failed for **${track.title}**. Skipping it.`);
			await this.onTrackEnd({ failed: true });
			return false;
		}
	}

	async onTrackEnd({ failed = false } = {}) {
		if (this.starting) return;
		this.killStream();
		const skipped = failed || this.skipping;
		this.skipping = false;
		this.failures = failed ? this.failures + 1 : 0;
		if (this.failures >= MAX_FAILURES && this.queue.size) {
			// Stop here so an outage doesn't post an error for every queued song.
			this.failures = 0;
			const limit = this.queue.limit;
			this.queue = new MusicQueue();
			this.queue.limit = limit;
			this.announce(`${MAX_FAILURES} songs in a row failed to play, so I cleared the queue.`);
			this.persistSoon();
			this.scheduleIdleLeave();
			return;
		}
		const next = this.queue.advance({
			loop: failed ? "off" : this.loop,
			skipped,
		});
		if (!next) {
			this.failures = 0;
			this.announce("Queue finished.");
			this.persistSoon();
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
		// A play command is still looking something up; it reschedules when done.
		if (this.loading) return;
		this.idleTimer = setTimeout(() => {
			this.announce("Leaving the voice channel because nothing is playing.");
			this.destroy();
		}, this.idleLeaveMs);
	}

	/** Keep the bot connected while a play command looks up a song. */
	beginLoading() {
		this.loading++;
		if (this.idleTimer) clearTimeout(this.idleTimer);
		this.idleTimer = null;
	}

	endLoading() {
		this.loading = Math.max(0, this.loading - 1);
		if (!this.loading && !this.destroyed && !this.queue.current && !this.idleTimer) this.scheduleIdleLeave();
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
			const ok = await this.playCurrent({ announce: false });
			if (!ok) return { error: "playback_failed", track };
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
		if (this.starting) {
			// The next song is still loading, so there is no audio to stop yet.
			this.generation++;
			this.starting = false;
			this.onTrackEnd().catch((err) => log.error("Skip failed:", err));
			return { skipped };
		}
		this.audioPlayer.stop(true);
		return { skipped };
	}

	pause() {
		if (!this.queue.current) return { error: "nothing" };
		if (this.paused) return { error: "already_paused" };
		const ok = this.audioPlayer.pause();
		if (!ok) return { error: "nothing" };
		this.paused = true;
		this.persistSoon();
		return { ok: true };
	}

	resume() {
		if (!this.queue.current) return { error: "nothing" };
		if (!this.paused) return { error: "not_paused" };
		const ok = this.audioPlayer.unpause();
		if (!ok) return { error: "nothing" };
		this.paused = false;
		this.persistSoon();
		return { ok: true };
	}

	setVolume(level) {
		// 100 is normal volume with no upper limit. The volume transformer clamps
		// every sample to the 16-bit range, so huge values only clip harder.
		if (typeof level !== "number" || !Number.isFinite(level) || level < 0) return false;
		this.volume = level;
		if (this.resource?.volume) {
			this.resource.volume.setVolume(level / 100);
		}
		this.persistSoon();
		return true;
	}

	setLoop(mode) {
		if (!["off", "track", "queue"].includes(mode)) return false;
		this.loop = mode;
		this.persistSoon();
		return true;
	}

	async setSpeed(level) {
		if (!validSpeed(level)) return false;
		if (level === this.speed) return true;
		const wasPaused = this.paused;
		const seek = this.queue.current ? this.sourcePosition() : 0;
		this.speed = level;
		this.persistSoon();
		if (!this.queue.current) return true;

		this.retuning = true;
		try {
			const ok = await this.playCurrent({ announce: false, seek });
			if (ok && wasPaused) this.pause();
			return ok;
		} finally {
			this.retuning = false;
		}
	}

	stopAndLeave() {
		this.destroy();
	}

	bindQueue() {
		this.queue.onChange = () => this.persistSoon();
	}

	sessionSnapshot() {
		return {
			guildId: this.guildId,
			voiceChannelId: this.voiceChannelId,
			textChannelId: this.textChannelId,
			volume: this.volume,
			speed: this.speed,
			loop: this.loop,
			paused: this.paused,
			position: this.sourcePosition(),
			current: sessionStore.serializeTrack(this.queue.current),
			upcoming: this.queue.tracks.map((track) => sessionStore.serializeTrack(track)).filter(Boolean),
			queueLimit: this.queue.limit,
		};
	}

	persistSoon() {
		if (this.destroyed || this.restoring) return;
		this.persistChain = this.persistChain.then(() => this.flushSession()).catch((err) => {
			log.warn(`Could not save music session: ${err.message}`);
		});
	}

	async flushSession() {
		if (this.destroyed && !shuttingDown) return;
		if (this.forgetSaved) return;
		const snapshot = this.sessionSnapshot();
		// Empty queues are dropped so a restart does not revive silence.
		if (!snapshot.current && !snapshot.upcoming.length) {
			await sessionStore.deleteSession(this.guildId);
			return;
		}
		if (!snapshot.voiceChannelId) return;
		await sessionStore.saveSession(snapshot);
	}

	startPositionSaves() {
		if (this.persistTimer) return;
		this.persistTimer = setInterval(() => {
			if (this.destroyed || this.paused || !this.queue.current) return;
			this.persistSoon();
		}, POSITION_SAVE_MS);
		this.persistTimer.unref?.();
	}

	stopPositionSaves() {
		if (this.persistTimer) clearInterval(this.persistTimer);
		this.persistTimer = null;
	}

	applySavedSession(saved) {
		this.restoring = true;
		try {
			this.voiceChannelId = saved.voiceChannelId;
			this.textChannelId = saved.textChannelId;
			this.volume = saved.volume;
			this.speed = saved.speed;
			this.loop = saved.loop;
			this.queue.limit = saved.queueLimit;
			this.queue.tracks = saved.upcoming.slice();
			this.queue._current = saved.current || saved.upcoming[0] || null;
			if (!saved.current && saved.upcoming.length) this.queue.tracks = saved.upcoming.slice(1);
			this.paused = saved.paused;
			this.seekBase = saved.position || 0;
		} finally {
			this.restoring = false;
		}
	}

	destroy({ keepSaved = shuttingDown } = {}) {
		this.destroyed = true;
		this.forgetSaved = !keepSaved;
		this.queue.onChange = null;
		this.stopPositionSaves();
		require("./video").stopSession(this.guildId);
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
		this.speed = DEFAULT_SPEED;
		this.seekBase = 0;
		this.filterProcess = null;
		this.retuning = false;
		players.delete(this.guildId);
		// A user stop or empty leave should forget the queue. A process restart
		// leaves the saved session so the next boot can put it back.
		// Wait for any in-flight save first so a late write cannot revive it.
		this.persistChain = this.persistChain
			.catch(() => {})
			.then(() => {
				if (keepSaved) return;
				return sessionStore.deleteSession(this.guildId);
			})
			.catch((err) => {
				log.warn(`Could not clear saved music session: ${err.message}`);
			});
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
		if (message.client?.db?.prisma) sessionStore.setPrisma(message.client.db.prisma);
		if (!session.connection || session.voiceChannelId !== voiceChannel.id) {
			try {
				await session.connect(voiceChannel);
			} catch (err) {
				log.error("Failed to join voice:", err);
				session.destroy();
				return { error: "I couldn't join your voice channel. Try again in a moment." };
			}
		}
		session.persistSoon();
		return { player: session, voiceChannel };
	}

	if (!player) {
		return { error: "Nothing is playing." };
	}

	player.client = message.client;
	player.textChannelId = message.channelId;
	if (message.client?.db?.prisma) sessionStore.setPrisma(message.client.db.prisma);
	player.persistSoon();
	return { player, voiceChannel };
}

async function persistAllSessions() {
	await Promise.all(
		[...players.values()].map((player) => player.flushSession().catch((err) => {
			log.warn(`Could not save music session: ${err.message}`);
		})),
	);
}

async function beginShutdown() {
	if (shuttingDown) return;
	shuttingDown = true;
	await persistAllSessions();
}

function hookShutdown() {
	if (shutdownHooked) return;
	shutdownHooked = true;
	const stop = () => {
		beginShutdown()
			.catch((err) => log.warn(`Music session shutdown save failed: ${err.message}`))
			.finally(() => process.exit(0));
	};
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
}

/**
 * After a restart, put back every saved guild queue that still has songs
 * and resume playback when Cassie can rejoin the same voice channel.
 */
async function restoreMusicSessions(client) {
	hookShutdown();
	if (client?.db?.prisma) sessionStore.setPrisma(client.db.prisma);
	const saved = await sessionStore.listSessions();
	let restored = 0;
	for (const session of saved) {
		if (!session.guildId || !sessionHasQueue(session)) {
			if (session.guildId) await sessionStore.deleteSession(session.guildId);
			continue;
		}
		// Another shard owns this guild, or someone already started a new session.
		if (getPlayer(session.guildId)) continue;
		let guild = client.guilds.cache.get(session.guildId);
		if (!guild && client.guilds.fetch) {
			guild = await client.guilds.fetch(session.guildId).catch(() => null);
		}
		if (!guild) continue;

		let voiceChannel = guild.channels.cache.get(session.voiceChannelId);
		if (!voiceChannel && guild.channels.fetch) {
			voiceChannel = await guild.channels.fetch(session.voiceChannelId).catch(() => null);
		}
		if (
			!voiceChannel ||
			(voiceChannel.type !== ChannelType.GuildVoice &&
				voiceChannel.type !== ChannelType.GuildStageVoice)
		) {
			await sessionStore.deleteSession(session.guildId);
			continue;
		}

		const me = guild.members.me || (await guild.members.fetchMe().catch(() => null));
		if (!me || voicePermissionError(voiceChannel, me)) {
			log.warn(`Could not restore music in guild ${session.guildId}: missing voice permissions`);
			continue;
		}

		const config = await loadMusicConfig(client.db?.prisma, session.guildId);
		const player = getOrCreatePlayer(session.guildId);
		player.client = client;
		player.applyConfig(config);
		player.applySavedSession(session);
		try {
			await player.connect(voiceChannel);
		} catch (err) {
			log.error(`Failed to rejoin voice for guild ${session.guildId}:`, err);
			player.destroy({ keepSaved: true });
			continue;
		}

		const seek = session.position || 0;
		const started = await player.playCurrent({ announce: false, seek });
		if (started && session.paused) player.pause();
		if (started) {
			player.announce(
				`Back after a restart. Still playing **${player.queue.current?.title || "the current song"}**.`,
				{ watch: true },
			);
			player.persistSoon();
			restored++;
		} else {
			player.destroy({ keepSaved: true });
		}
	}
	if (restored) log.info(`Restored ${restored} music session(s)`);
	return restored;
}

function sessionHasQueue(session) {
	return Boolean(session?.current) || (Array.isArray(session?.upcoming) && session.upcoming.length > 0);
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
			// Discord drops the bot from voice when the process restarts.
			// Keep the saved session so the next boot can restore the queue.
			player.destroy({ keepSaved: true });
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
	resolveQuery,
	resolveTrack,
	handleVoiceState,
	voicePermissionError,
	restoreMusicSessions,
	persistAllSessions,
	beginShutdown,
	DEFAULT_VOLUME,
};
