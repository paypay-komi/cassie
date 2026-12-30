const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "53dc42ae-a5b5-400a-98e3-d223e3a05dc6",
	name: "reorder",
	parent: "music",
	aliases: ["move", "mv"],
	description: "Move a queued song to a new position.",
	usage: "music reorder <from> <to>",
	examples: ["{prefix}music reorder 3 1"],
	dmUse: false,
	args: ArgsBuilder.create()
		.integer("from", {
			required: true,
			description: "Current queue position from `music queue`, starting at 1",
		})
		.integer("to", {
			required: true,
			description: "New queue position, starting at 1",
		}),

	async execute(message, args) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);

		const from = Number(args[0]);
		const to = Number(args[1]);
		if (!args[0] || !args[1] || !Number.isInteger(from) || !Number.isInteger(to)) {
			return replyError(message, "Give two queue positions, like `music reorder 3 1`.");
		}

		const result = session.player.queue.move(from, to);
		if (result.error === "bad_position") {
			if (!result.length) {
				return replyError(message, "The queue is empty, so there is nothing to reorder.");
			}
			return replyError(message, `Bad position. Pick numbers from 1 to ${result.length}.`);
		}
		if (result.unchanged) {
			return replyOk(message, `**${result.track.title}** is already at position **${result.to}**.`);
		}
		return replyOk(
			message,
			`Moved **${result.track.title}** from position **${result.from}** to **${result.to}**.`,
		);
	},
};
