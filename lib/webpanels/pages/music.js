const { f, fail } = require("../fields");
const { commandAction, user } = require("../helpers");
const { loadMusicConfig, saveMusicConfig } = require("../../music/config");
const { getPlayer } = require("../../music/player");
const { formatDuration } = require("../../music/format");
const { MAX_QUEUE } = require("../../music/queue");

const LOOPS = [["off", "Off"], ["track", "Repeat current song"], ["queue", "Repeat the queue"]];

// Live controls run the real music command, so voice and DJ checks apply.
const control = (id, label, line, extra = {}) =>
	commandAction({
		id,
		label,
		build: () => line,
		...extra,
	});

// Identify queued songs by the track itself so a stale page cannot remove the wrong one.
const trackIds = new WeakMap();
let nextTrackId = 0;
function trackId(track) {
	if (!trackIds.has(track)) trackIds.set(track, `t${++nextTrackId}`);
	return trackIds.get(track);
}

function live(action) {
	const run = action.run;
	action.run = async (ctx, values, item) => {
		const player = getPlayer(ctx.guildId);
		return run(ctx, { ...values, _channel: player?.textChannelId || undefined }, item);
	};
	return action;
}

module.exports = {
	id: "music",
	sections: [
		{
			id: "music-settings",
			title: "Music settings",
			description: "Defaults Cassie uses whenever someone starts a music session in this server.",
			commands: ["music play", "music volume", "music loop"],
			perms: ["ManageGuild"],
			botPerms: ["Connect", "Speak"],
			fields: [
				// No upper limit, matching the music volume command.
				f.number("defaultVolume", "Starting volume", { min: 0, float: true, unit: "%", hint: "Volume when a new session starts. 100 is normal; higher values can distort." }),
				f.select("defaultLoop", "Starting loop mode", { options: LOOPS }),
				f.number("maxQueue", "Queue limit", { min: 1, max: MAX_QUEUE, unit: "songs", hint: `Up to ${MAX_QUEUE} upcoming songs.` }),
				f.role("djRoleId", "DJ role", {
					placeholder: "Everyone can control playback",
					help: "When set, only this role and members with Manage Server can skip, pause, stop, change volume or speed, or edit the queue.",
				}),
				f.duration("idleLeaveSec", "Leave after the queue ends", { min: 10, max: 3600, defaultUnit: 1 }),
				f.duration("emptyLeaveSec", "Leave after everyone leaves", { min: 10, max: 3600, defaultUnit: 1 }),
				f.toggle("announceTracks", "Announce each new song", { hint: "Post the now-playing message when the next song starts." }),
			],
			load: (ctx) => loadMusicConfig(ctx.prisma, ctx.guildId),
			async save(ctx, values) {
				await saveMusicConfig(ctx.prisma, ctx.guildId, values);
				getPlayer(ctx.guildId)?.applyConfig(values);
			},
		},
		{
			id: "music-player",
			title: "Player",
			description: "Control the current session. You must be in the same voice channel as Cassie.",
			commands: ["music play", "music pause", "music resume", "music skip", "music stop", "music shuffle", "music clear", "music volume", "music speed", "music loop", "music nowplaying", "music watch"],
			refresh: true,
			memberOnly: true,
			async stats(ctx) {
				const p = getPlayer(ctx.guildId);
				if (!p) return [{ label: "Status", value: "Idle", note: "Join a voice channel in Discord, then play a song below." }];
				const t = p.queue.current;
				return [
					{ label: p.paused ? "Paused" : "Now playing", value: t?.title || "Nothing", note: t?.requestedBy ? `Requested by ${user(t.requestedBy)}` : "" },
					{ label: "Voice channel", value: ctx.guild.channels.cache.get(p.voiceChannelId)?.name || "Unknown" },
					{ label: "Volume", value: `${p.volume}%` },
					{ label: "Speed", value: `${p.speed || 1}x` },
					{ label: "Loop", value: p.loop },
				];
			},
			actions: [
				commandAction({
					id: "play",
					label: "Play or queue a song",
					button: "Play",
					channel: "Announcement channel",
					fields: [f.text("query", "Song or link", { required: true, maxLength: 300, placeholder: "Song name, YouTube link, or playlist" })],
					build: (v) => `music play ${v.query}`,
				}),
				live(control("pause", "Pause", "music pause")),
				live(control("resume", "Resume", "music resume")),
				live(control("skip", "Skip", "music skip")),
				live(control("shuffle", "Shuffle queue", "music shuffle")),
				live(control("clear", "Clear queue", "music clear", { confirm: "Remove every upcoming song?" })),
				live(control("stop", "Stop and leave", "music stop", { danger: true, confirm: "Stop playback and disconnect Cassie?" })),
				live(commandAction({
					id: "volume",
					label: "Change volume now",
					button: "Set volume",
					fields: [f.number("level", "Volume", { min: 0, float: true, unit: "%", hint: "100 is normal. Higher values can distort." })],
					values: async (ctx) => ({ level: getPlayer(ctx.guildId)?.volume ?? (await loadMusicConfig(ctx.prisma, ctx.guildId)).defaultVolume }),
					build: (v) => `music volume ${v.level}`,
				})),
				live(commandAction({
					id: "speed",
					label: "Change speed now",
					button: "Set speed",
					fields: [f.number("rate", "Speed", { min: 0, float: true, unit: "x", hint: "1 is normal. Any number greater than 0." })],
					values: async (ctx) => ({ rate: getPlayer(ctx.guildId)?.speed ?? 1 }),
					build: (v) => `music speed ${v.rate}`,
				})),
				live(commandAction({
					id: "loop",
					label: "Change loop mode now",
					button: "Set loop",
					fields: [f.select("mode", "Loop", { options: LOOPS })],
					values: async (ctx) => ({ mode: getPlayer(ctx.guildId)?.loop || "off" }),
					build: (v) => `music loop ${v.mode}`,
				})),
			],
		},
		{
			id: "music-queue",
			title: "Queue",
			description: "Songs waiting to play.",
			commands: ["music queue", "music remove", "music reorder"],
			refresh: true,
			memberOnly: true,
			empty: "The queue is empty.",
			items(ctx) {
				const p = getPlayer(ctx.guildId);
				if (!p) return [];
				return p.queue.snapshot().upcoming.map(({ position, track }) => ({
					id: trackId(track),
					title: `${position}. ${track.title}`,
					meta: [track.duration != null ? formatDuration(track.duration) : null, track.requestedBy ? user(track.requestedBy) : null]
						.filter(Boolean)
						.join(" · "),
				}));
			},
			itemActions: [
				live(commandAction({
					id: "remove",
					label: "Remove",
					build: (v, item, ctx) => {
						const entry = getPlayer(ctx.guildId)?.queue.snapshot().upcoming.find((u) => trackId(u.track) === item.id);
						if (!entry) fail("That song is no longer in the queue.", 404);
						return `music remove ${entry.position}`;
					},
				})),
				live(commandAction({
					id: "reorder",
					label: "Move",
					fields: [f.number("to", "New position", { min: 1, hint: "Queue position to move this song to, starting at 1." })],
					build: (v, item, ctx) => {
						const entry = getPlayer(ctx.guildId)?.queue.snapshot().upcoming.find((u) => trackId(u.track) === item.id);
						if (!entry) fail("That song is no longer in the queue.", 404);
						return `music reorder ${entry.position} ${v.to}`;
					},
				})),
			],
		},
	],
};
