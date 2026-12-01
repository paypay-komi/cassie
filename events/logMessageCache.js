const { Events } = require("discord.js");
const cache = require("../lib/deletedMessageCache");

module.exports = {
	name: Events.MessageCreate,
	description: "pre-caches messages for deleted-message logging",
	async execute(client, message) {
		if (!message.guild || message.author?.bot) return;
		await cache.cacheMessage(client, message).catch(() => {});
	},
};
