const { requireSession } = require("../../../lib/music/player");
const { reply, replyError } = require("../../../lib/music/ui");
const { formatQueue } = require("../../../lib/music/format");

module.exports = {
	commandId: "3f142e0a-041a-4f5b-b952-888849300192",
	name: "queue",
	parent: "music",
	aliases: ["list", "q"],
	description: "Show the current song and upcoming queue.",
	usage: "music queue",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true, view: true });
		if (session.error) return replyError(message, session.error);
		return reply(message, formatQueue(session.player));
	},
};
