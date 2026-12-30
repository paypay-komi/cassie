const { requireSession } = require("../../../lib/music/player");
const { replyError, replyWithWatch } = require("../../../lib/music/ui");
const { trackLine } = require("../../../lib/music/format");
const { activityAvailable, activityEnabled, canLaunchFor, canUseActivities } = require("../../../lib/music/activity");
const { audioOnly } = require("../../../lib/music/video");

module.exports = {
	commandId: "6f1d2c8a-4b7e-4e39-9a51-2c8d7e0b4f63",
	name: "watch",
	parent: "music",
	aliases: ["video"],
	description: "Watch the video of the song that is playing.",
	usage: "music watch",
	dmUse: false,

	launchActivity(interaction) {
		return canLaunchFor(interaction, { starting: false });
	},

	async execute(message) {
		// The slash command already opened the Activity.
		if (message.activityLaunched) return;
		if (!activityAvailable(message.client)) {
			return replyError(message, activityEnabled(message.client)
				? "Video isn't available on this server yet."
				: "The video Activity isn't turned on for Cassie yet.");
		}
		const session = await requireSession(message, { control: true, view: true });
		if (session.error) return replyError(message, session.error);
		const current = session.player.queue.current;
		if (!current) return replyError(message, "Nothing is playing.");
		const interaction = message._interaction;
		if (interaction && !canUseActivities(interaction)) {
			return replyError(message, "You need the **Use Activities** permission in this channel to watch video.");
		}
		if (audioOnly(current)) return replyError(message, `**${current.title}** is audio only, so there's no video to watch.`);
		return replyWithWatch(message, `Press **Watch video** to open ${trackLine(current)}`);
	},
};
