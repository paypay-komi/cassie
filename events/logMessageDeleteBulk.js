const { Events } = require("discord.js");
const engine = require("../lib/deletedMessageLog");

module.exports = {
	name: Events.MessageBulkDelete,
	description: "logs bulk message deletions to configured destinations",
	async execute(client, messages, channel) {
		if (!channel?.guild) return;
		await engine.handleBulk(client, messages, channel).catch(() => {});
	},
};
