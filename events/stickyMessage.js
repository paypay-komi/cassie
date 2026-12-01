const { Events } = require("discord.js");
const sticky = require("../lib/sticky");

module.exports = {
	name: Events.MessageCreate,
	description: "keeps sticky messages pinned to the bottom of their channel",
	async execute(client, message) {
		if (!message.guild || message.author?.bot || message.webhookId) return;
		const s = await sticky
			.loadSticky(client.db.prisma, message.channelId)
			.catch(() => null);
		if (!s || !s.enabled) return;
		sticky.schedule(client, s);
	},
};
