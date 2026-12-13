const { buildMessage } = require("../../lib/v2Reply");

module.exports = {
	commandId: "496f74bd-80fa-4f05-848a-155e70a68287",
	name: "avatar",
	aliases: ["av", "pfp"],
	description: "Show a user's avatar.",
	slash: false,
	category: {
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	},
	async execute(message) {
		const user = message.mentions.users.first() || message.author;
		const url = user.displayAvatarURL({ size: 512, extension: "png" });
		if (!url) return message.reply(buildMessage("No avatar to show."));
		return message.reply({
			content: `**${user.username}**\n${url}`,
			allowedMentions: { parse: [] },
		});
	},
};
