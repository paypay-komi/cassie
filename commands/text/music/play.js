const { PermissionsBitField } = require("discord.js");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession, resolveQuery } = require("../../../lib/music/player");
const { reply, replyError, replyOk } = require("../../../lib/music/ui");
const { trackLine } = require("../../../lib/music/format");
const { parseLink } = require("../../../lib/music/links");

module.exports = {
	commandId: "233b56c1-65cf-44a8-92d3-f9512534d4a5",
	name: "play",
	parent: "music",
	description: "Join your voice channel and play a search or URL.",
	usage: "music play <song or url>",
	dmUse: false,
	args: ArgsBuilder.create().string("query", {
		required: true,
		description: "Song name, or a Spotify / YouTube / SoundCloud / audio link",
	}),
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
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
		if (session.error) return replyError(message, session.error);
		const { player } = session;
		player.beginLoading();
		try {
			return await loadAndPlay(message, player, query, link);
		} finally {
			player.endLoading();
		}
	},
};

async function loadAndPlay(message, player, query, link) {
	await reply(message, link ? "Loading that link…" : `Looking up **${query.slice(0, 150)}**…`);

	let resolved;
	try {
		resolved = await resolveQuery(query, message.author.id);
	} catch (err) {
		if (err.detail) return replyError(message, err.detail);
		if (err.code === "not_found") {
			return replyError(message, "Search found nothing. Try a different name or a direct link.");
		}
		return replyError(message, "Playback failed while looking that track up.");
	}

	if (player.destroyed) {
		return replyError(message, "Playback was stopped while that song was loading.");
	}

	const [track, ...rest] = resolved.tracks;
	const result = await player.enqueueAndMaybeStart(track);
	if (result.error === "full") {
		return replyError(message, `The queue is full (${player.queue.limit} songs). Remove something first.`);
	}
	if (result.error) {
		return replyError(message, `Playback failed for **${track.title}**.`);
	}

	if (resolved.collection) {
		let added = 1;
		for (const next of rest) {
			if (player.queue.enqueue(next).error) break;
			added++;
		}
		const { kind, name, total } = resolved.collection;
		const skipped = total > added ? ` (${added} of ${total})` : "";
		const lead = result.started ? `Playing ${trackLine(track)}\n` : "";
		return replyOk(message, `${lead}Added **${added}** song${added === 1 ? "" : "s"} from the Spotify ${kind} **${name}**${skipped}.`);
	}

	if (result.started) {
		return replyOk(message, `Playing ${trackLine(track)}`);
	}
	return replyOk(
		message,
		`Queued ${trackLine(track)} at position **${result.position}**.`,
	);
}
