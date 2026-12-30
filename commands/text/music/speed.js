const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession } = require("../../../lib/music/player");
const { reply, replyError, replyOk } = require("../../../lib/music/ui");
const { MIN_SPEED, MAX_SPEED, formatSpeed, validSpeed } = require("../../../lib/music/tempo");

const HINT = `1 is normal speed. Pick a number from ${MIN_SPEED} to ${MAX_SPEED}.`;

module.exports = {
	commandId: "3ca97586-cd55-4568-a786-312c6e7cdf3b",
	name: "speed",
	parent: "music",
	aliases: ["tempo"],
	description: "Show or set playback speed. 1 is normal; from 0.25 to 3.",
	usage: "music speed [rate]",
	examples: ["{prefix}music speed 1.5", "{prefix}music speed 2"],
	dmUse: false,
	args: ArgsBuilder.create().number("rate", {
		description: "1 is normal. From 0.25 to 3",
	}),

	async execute(message, args) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);

		if (!args[0]) {
			return reply(message, `Speed is **${formatSpeed(session.player.speed)}**. ${HINT}`);
		}

		const raw = args[0].replace(/x$/i, "");
		const rate = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN;
		if (Number.isNaN(rate) || !validSpeed(rate)) {
			return replyError(message, `Speed must be a number from ${MIN_SPEED} to ${MAX_SPEED}.`);
		}

		const changed = await session.player.setSpeed(rate);
		if (!changed) {
			return replyError(message, "I couldn't change the playback speed. Try again in a moment.");
		}
		return replyOk(message, `Speed set to **${formatSpeed(rate)}**.`);
	},
};
