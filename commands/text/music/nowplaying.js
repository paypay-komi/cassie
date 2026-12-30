const { requireSession } = require("../../../lib/music/player");
const { replyWithWatch, replyError } = require("../../../lib/music/ui");
const { formatNowPlaying } = require("../../../lib/music/format");

module.exports = {
	commandId: "9069a061-9a00-4e59-a6e3-22325651d92b",
	name: "nowplaying",
	parent: "music",
	aliases: ["np"],
	description: "Show the song that is playing right now.",
	usage: "music nowplaying",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true, view: true });
		if (session.error) return replyError(message, session.error);
		if (!session.player.queue.current) {
			return replyError(message, "Nothing is playing.");
		}
		return replyWithWatch(message, formatNowPlaying(session.player), undefined, session.player.queue.current);
	},
};
