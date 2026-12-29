const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { requireSession } = require("../../../lib/music/player");
const { reply, replyError, replyOk } = require("../../../lib/music/ui");

module.exports = {
	commandId: "50b3629e-59c5-40b9-9194-ba75a0676494",
	name: "volume",
	parent: "music",
	aliases: ["vol"],
	description: "Show or set playback volume from 0 to 100.",
	usage: "music volume [0-100]",
	dmUse: false,
	args: ArgsBuilder.create().integer("level", {
		description: "Volume from 0 to 100",
	}),

	async execute(message, args) {
		const session = await requireSession(message, { control: true });
		if (session.error) return replyError(message, session.error);

		if (!args[0]) {
			return reply(message, `Volume is **${session.player.volume}%**.`);
		}

		const level = Number(args[0]);
		if (!Number.isInteger(level) || level < 0 || level > 100) {
			return replyError(message, "Volume must be a whole number from 0 to 100.");
		}
		session.player.setVolume(level);
		return replyOk(message, `Volume set to **${level}%**.`);
	},
};
