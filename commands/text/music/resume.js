const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "75fb6e0b-627a-4aab-96c6-54a3ef976999",
	name: "resume",
	parent: "music",
	aliases: ["unpause"],
	description: "Resume a paused song.",
	usage: "music resume",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);
		const result = session.player.resume();
		if (result.error === "not_paused") {
			return replyError(message, "Playback is not paused.");
		}
		if (result.error) return replyError(message, "Nothing is playing.");
		return replyOk(message, "Resumed.");
	},
};
