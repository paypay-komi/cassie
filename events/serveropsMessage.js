const { Events } = require("discord.js");
const cache = require("../lib/serverops/cache");
const runtime = require("../lib/serverops/runtime");

module.exports = {
	name: Events.MessageCreate,
	description: "Burrow filters, prefix-free commands, reactions, and replies",
	async execute(client, message) {
		// Mutate before any await so the text command listener sees the prefix.
		cache.maybePrefix(message);
		return runtime.onMessage(client, message);
	},
};
