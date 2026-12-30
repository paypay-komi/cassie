const { PermissionsBitField } = require("discord.js");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession, resolveQuery } = require("../../../lib/music/player");
const { reply, replyError, replyOk, replyWithWatch, OK } = require("../../../lib/music/ui");
const { audioOnly } = require("../../../lib/music/video");
const { finishStart, notePlayError, clearPlayError, canLaunchFor, activityAvailable, withWatchButton } = require("../../../lib/music/activity");
const { trackLine } = require("../../../lib/music/format");
const { parseLink, isSoundcloudUrl } = require("../../../lib/music/links");

module.exports = {
	commandId: "233b56c1-65cf-44a8-92d3-f9512534d4a5",
	name: "play",
	parent: "music",
	description: "Join your voice channel and play a search, URL, or YouTube playlist.",
	usage: "music play <song, url, or playlist>",
	dmUse: false,
	args: ArgsBuilder.create().string("query", {
		required: true,
		description: "Song name, link, or YouTube playlist. Add the word playlist to expand a watch link.",
	}),
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	// Open the video Activity when a slash command starts playback.
	launchActivity(interaction) {
		const query = String(interaction.options.getString("query") || "").trim();
		if (!query) return false;
		const link = parseLink(query);
		if (link?.unsupported) return false;
		// Links that are plainly audio only don't need the video Activity.
		if (link && (isSoundcloudUrl(link.url) || /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac)$/i.test(new URL(link.url).pathname))) return false;
		return canLaunchFor(interaction, { starting: true });
	},

	async execute(message, args) {
		try {
			return await play(message, args);
		} finally {
			if (message.activityLaunched) finishStart(message.guildId);
		}
	},
};

async function play(message, args) {
	// With no text, play an audio file attached to the message.
	const attachment = message.attachments?.first?.()?.url || "";
	const query = args.join(" ").trim() || attachment;
	if (!query) {
		return replyError(message, "Give a song name or a link. Example: `music play never gonna give you up`");
	}

	const link = parseLink(query);
	if (link?.unsupported) {
		return replyError(message, "I can't open that kind of link. Try a Spotify, YouTube, or SoundCloud link, or a song name.");
	}

	const session = await requireSession(message, { join: true });
	if (session.error) {
		if (message.activityLaunched) notePlayError(message.guildId, session.error);
		return replyError(message, session.error);
	}
	const { player } = session;
	player.beginLoading();
	try {
		return await loadAndPlay(message, player, query, link);
	} finally {
		player.endLoading();
	}
}

async function loadAndPlay(message, player, query, link) {
	clearPlayError(player.guildId);
	const failed = (text) => {
		if (message.activityLaunched) notePlayError(player.guildId, text);
		return replyError(message, text);
	};
	await reply(message, link ? "Loading that link…" : `Looking up **${query.slice(0, 150)}**…`);

	let resolved;
	try {
		resolved = await resolveQuery(query, message.author.id);
	} catch (err) {
		if (err.detail) return failed(err.detail);
		if (err.code === "not_found") {
			return failed("Search found nothing. Try a different name or a direct link.");
		}
		return failed("Playback failed while looking that track up.");
	}

	if (player.destroyed) {
		return failed("Playback was stopped while that song was loading.");
	}

	const started = (text, playing) => {
		// Dashboard runs keep replies on the website, so post the offer in Discord.
		if (message.webRun && message.webRun.mode === "quiet" && activityAvailable(message.client) && !audioOnly(playing)) {
			message.channel.send(withWatchButton(message.client, text, OK, playing)).catch(() => {});
		}
		return replyWithWatch(message, text, OK, playing);
	};

	if (resolved.collection) {
		return playCollection(message, player, resolved, failed, started);
	}

	const [track] = resolved.tracks;
	const result = await player.enqueueAndMaybeStart(track);
	if (result.error === "full") {
		return failed(`The queue is full (${player.queue.limit} songs). Remove something first.`);
	}
	if (result.error) {
		return failed(`Playback failed for **${track.title}**.`);
	}

	if (result.started) {
		return started(`Playing ${trackLine(track)}`, track);
	}
	return replyOk(
		message,
		`Queued ${trackLine(track)} at position **${result.position}**.`,
	);
}

function collectionSummary(collection, added, playing, started) {
	const youtube = collection.source === "youtube";
	const noun = youtube ? "video" : "song";
	const from = youtube
		? `the YouTube playlist **${collection.name}**`
		: `the Spotify ${collection.kind} **${collection.name}**`;
	const partial = collection.total > added ? ` (${added} of ${collection.total})` : "";
	const skipped = collection.unavailable
		? ` Skipped **${collection.unavailable}** unavailable.`
		: "";
	const lead = started && playing ? `Playing ${trackLine(playing)}\n` : "";
	return `${lead}Added **${added}** ${noun}${added === 1 ? "" : "s"} from ${from}${partial}.${skipped}`;
}

async function playCollection(message, player, resolved, failed, started) {
	const tracks = resolved.tracks;
	const [track, ...rest] = tracks;
	let added = 0;
	let didStart = false;

	if (!player.queue.current) {
		// Queue the rest before starting so a failed first video can fall through
		// to the next one instead of dropping the playlist.
		player.queue.current = track;
		added = 1;
		for (const next of rest) {
			if (player.queue.enqueue(next).error) break;
			added++;
		}
		if (player.destroyed) {
			return failed("Playback was stopped while that song was loading.");
		}
		await player.playCurrent({ announce: false });
		if (player.destroyed) {
			return failed("Playback was stopped while that song was loading.");
		}
		if (!player.queue.current) {
			return failed(`Playback failed for **${track.title}**.`);
		}
		didStart = true;
	} else {
		if (player.queue.size >= player.queue.limit) {
			return failed(`The queue is full (${player.queue.limit} songs). Remove something first.`);
		}
		for (const next of tracks) {
			if (player.queue.enqueue(next).error) break;
			added++;
		}
	}

	const playing = player.queue.current || track;
	const summary = collectionSummary(resolved.collection, added, playing, didStart);
	return didStart ? started(summary, playing) : replyOk(message, summary);
}
