const { Events } = require("discord.js");
const engine = require("../lib/deletedMessageLog");

module.exports = {
	name: Events.MessageDelete,
	description: "logs deleted messages to configured destinations",
	async execute(client, message) {
		if (!message.guild) return;
		await engine.handleDelete(client, message).catch(() => {});
	},
};
