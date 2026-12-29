module.exports = {
	commandId: "a96c2a50-a371-4cf9-9e12-f3d1bd5048c9",
	name: "music",
	aliases: ["m", "play"],
	description: "Play music in your voice channel, with a per-server queue.",
	usage: "music [play] <song or url>",
	dmUse: false,
	defaultSubcommand: "play",
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
};
