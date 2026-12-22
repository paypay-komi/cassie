const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "1ae4de54-6645-41d9-bd3a-f539f7e56bbc",
	name: "clear",
	parent: "music",
	description: "Clear upcoming songs and keep the current one playing.",
	usage: "music clear",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);
		const count = session.player.queue.clear();
		if (!count) return replyError(message, "The queue is already empty.");
		return replyOk(message, `Cleared **${count}** song${count === 1 ? "" : "s"} from the queue.`);
	},
};
