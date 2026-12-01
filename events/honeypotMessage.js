const { Events } = require("discord.js");
const honeypot = require("../lib/honeypot");
const { getLogger } = require("../lib/logger");

const log = getLogger("HoneypotEvent");

module.exports = {
	name: Events.MessageCreate,
	description: "Punishes anyone who posts in a configured honeypot channel",

	async execute(client, message) {
		if (!message.guild || message.system || !message.author) return;
		if (message.author.id === client.user?.id) return;
		if (!message.channel?.id) return;
		try {
			await honeypot.handleMessage(client, message);
		} catch (err) {
			log.warn(`Honeypot handler error: ${err.message}`);
		}
	},
};
