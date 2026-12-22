const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "32eb5c07-78f4-4717-b27d-e9fe21d082bf",
	name: "shuffle",
	parent: "music",
	description: "Shuffle the upcoming songs. The current song stays put.",
	usage: "music shuffle",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);
		if (session.player.queue.size < 2) {
			return replyError(message, "Need at least two queued songs to shuffle.");
		}
		const count = session.player.queue.shuffle();
		return replyOk(message, `Shuffled **${count}** queued songs.`);
	},
};
