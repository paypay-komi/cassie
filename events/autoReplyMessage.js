const { Events } = require("discord.js");
const replies = require("../lib/autoreply");
const { neuterPings } = require("../lib/publicText");

module.exports = {
	name: Events.MessageCreate,
	description: "Sends configured auto replies",
	async execute(client, message) {
		if (!message.guild || message.author?.bot || message.webhookId) return;
		const prefix = await client.db.guild.getPrefix(message.guildId).catch(() => "c.");
		if (message.content.startsWith(prefix)) return;
		const rows = await replies.repliesFor(client.db.prisma, message.guildId).catch(() => []);
		const hit = replies.pickReply(rows, message.content);
		if (!hit) return;
		if (!replies.cooledDown(`${message.channelId}:${hit.id}`)) return;
		await message.reply({
			content: neuterPings(hit.response).slice(0, 500),
			allowedMentions: { parse: [] },
		}).catch(() => {});
	},
};
