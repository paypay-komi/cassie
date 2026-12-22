const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession } = require("../../../lib/music/player");
const { replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "55325633-3ddc-49d0-b857-cef8ed1f2b84",
	name: "remove",
	parent: "music",
	aliases: ["rm"],
	description: "Remove a song from the queue by its position.",
	usage: "music remove <position>",
	dmUse: false,
	args: ArgsBuilder.create().integer("position", {
		required: true,
		description: "Queue position from `music queue`, starting at 1",
	}),

	async execute(message, args) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);

		const raw = args[0];
		const position = Number(raw);
		if (!raw || !Number.isInteger(position)) {
			return replyError(message, "Give a queue position, like `music remove 2`.");
		}

		const result = session.player.queue.remove(position);
		if (result.error === "bad_position") {
			if (!result.length) {
				return replyError(message, "The queue is empty, so there is nothing to remove.");
			}
			return replyError(
				message,
				`Bad position. Pick a number from 1 to ${result.length}.`,
			);
		}
		return replyOk(
			message,
			`Removed **${result.removed.title}** from position **${result.position}**.`,
		);
	},
};
