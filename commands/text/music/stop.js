const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "f5d15f73-6d5a-44e1-b983-5b873716f6d5",
	name: "stop",
	parent: "music",
	aliases: ["leave", "disconnect"],
	description: "Stop playback, clear the queue, and leave the voice channel.",
	usage: "music stop",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);
		session.player.stopAndLeave();
		return replyOk(message, "Stopped playback and left the voice channel.");
	},
};
