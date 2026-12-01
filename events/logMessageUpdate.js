const { Events } = require("discord.js");
const engine = require("../lib/deletedMessageLog");

module.exports = {
	name: Events.MessageUpdate,
	description: "logs edited messages to configured destinations",
	async execute(client, oldMessage, newMessage) {
		if (!newMessage?.guild) return;
		if (newMessage.partial) {
			try {
				await newMessage.fetch();
			} catch {
				/* message is gone; nothing to log */
			}
		}
		await engine.handleUpdate(client, oldMessage, newMessage).catch(() => {});
	},
};
