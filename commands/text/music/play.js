const { PermissionsBitField } = require("discord.js");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession, resolveTrack } = require("../../../lib/music/player");
const { reply, replyError, replyOk } = require("../../../lib/music/ui");
const { trackLine } = require("../../../lib/music/format");

module.exports = {
	commandId: "233b56c1-65cf-44a8-92d3-f9512534d4a5",
	name: "play",
	parent: "music",
	description: "Join your voice channel and play a search or URL.",
	usage: "music play <song or url>",
	dmUse: false,
	args: ArgsBuilder.create().string("query", {
		required: true,
		description: "Song name, or a YouTube / SoundCloud / audio URL",
	}),
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],

	async execute(message, args) {
		const query = args.join(" ").trim();
		if (!query) {
			return replyError(message, "Give a song name or a URL. Example: `music play never gonna give you up`");
		}

		const session = await requireSession(message, { join: true });
		if (session.error) return replyError(message, session.error);

		await reply(message, `Looking up **${query.slice(0, 150)}**…`);

		let track;
		try {
			track = await resolveTrack(query, message.author.id);
		} catch (err) {
			if (err.code === "not_found") {
				return replyError(
					message,
					err.detail || "Search found nothing. Try a different name or a direct link.",
				);
			}
			return replyError(
				message,
				err.detail || "Playback failed while looking that track up.",
			);
		}

		const result = await session.player.enqueueAndMaybeStart(track);
		if (result.error === "full") {
			return replyError(message, `The queue is full (${session.player.queue.limit} songs). Remove something first.`);
		}
		if (result.started) {
			return replyOk(message, `Playing ${trackLine(track)}`);
		}
		return replyOk(
			message,
			`Queued ${trackLine(track)} at position **${result.position}**.`,
		);
	},
};
