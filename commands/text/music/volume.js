const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession } = require("../../../lib/music/player");
const { reply, replyError, replyOk } = require("../../../lib/music/ui");

const HINT = "100 is normal volume. There is no upper limit; higher values amplify and distort the audio.";

module.exports = {
	commandId: "50b3629e-59c5-40b9-9194-ba75a0676494",
	name: "volume",
	parent: "music",
	aliases: ["vol"],
	description: "Show or set volume. 100 is normal; there is no upper limit, and higher values distort.",
	usage: "music volume [level]",
	examples: ["{prefix}music volume 100", "{prefix}music volume 2000"],
	dmUse: false,
	args: ArgsBuilder.create().number("level", {
		description: "100 is normal. No upper limit; higher values amplify and distort the audio",
	}),

	async execute(message, args) {
		const session = await requireSession(message, { control: true, view: !args[0] });
		if (session.error) return replyError(message, session.error);

		if (!args[0]) {
			return reply(message, `Volume is **${session.player.volume}%**. ${HINT}`);
		}

		const raw = args[0].replace(/%$/, "");
		const level = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN;
		if (!session.player.setVolume(level)) {
			return replyError(message, `Volume must be a number of 0 or more. ${HINT}`);
		}
		const note = level > 100 ? " Anything above 100 amplifies and can distort the audio." : "";
		return replyOk(message, `Volume set to **${level}%**.${note}`);
	},
};
