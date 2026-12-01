const { Events } = require("discord.js");
const spores = require("../lib/spores");

module.exports = {
	name: Events.MessageCreate,
	description: "spores: x-link fix + emote echo prompts",

	async execute(client, message) {
		if (message.author?.bot || !message.guild) return;
		if (!message.content) return;
		spores.onMessage(message);
	},
};
