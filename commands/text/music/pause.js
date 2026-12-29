const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "969fd5de-1d0e-4386-a340-c7d50827fcb2",
	name: "pause",
	parent: "music",
	description: "Pause the current song.",
	usage: "music pause",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);
		const result = session.player.pause();
		if (result.error === "already_paused") {
			return replyError(message, "Playback is already paused.");
		}
		if (result.error) return replyError(message, "Nothing is playing.");
		return replyOk(message, "Paused.");
	},
};
