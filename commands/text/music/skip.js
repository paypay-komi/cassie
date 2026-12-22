const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "e47bbe15-f568-4283-905c-f76b91e1d9aa",
	name: "skip",
	parent: "music",
	aliases: ["next"],
	description: "Skip the current song.",
	usage: "music skip",
	dmUse: false,

	async execute(message) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);
		const result = session.player.skip();
		if (result.error) return replyError(message, "Nothing is playing.");
		return replyOk(message, `Skipped **${result.skipped.title}**.`);
	},
};
