const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession } = require("../../../lib/music/player");
const { reply, replyError, replyOk } = require("../../../lib/music/ui");

const MODES = new Set(["off", "track", "queue"]);

module.exports = {
	commandId: "a22f48bc-2008-4905-a59d-b32f8b812286",
	name: "loop",
	parent: "music",
	aliases: ["repeat"],
	description: "Loop the current track, the whole queue, or turn looping off.",
	usage: "music loop [off|track|queue]",
	dmUse: false,
	args: ArgsBuilder.create().string("mode", {
		description: "off, track, or queue",
	}),

	async execute(message, args) {
		const session = await requireSession(message, { control: true, view: !args[0] });
		if (session.error) return replyError(message, session.error);

		const raw = (args[0] || "").toLowerCase();
		if (!raw) {
			return reply(message, `Loop is currently **${session.player.loop}**. Use \`off\`, \`track\`, or \`queue\`.`);
		}

		const mode = raw === "song" || raw === "one" ? "track" : raw === "all" ? "queue" : raw;
		if (!MODES.has(mode)) {
			return replyError(message, "Loop mode must be `off`, `track`, or `queue`.");
		}
		session.player.setLoop(mode);
		return replyOk(message, `Loop set to **${mode}**.`);
	},
};
