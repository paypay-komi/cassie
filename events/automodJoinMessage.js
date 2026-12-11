const { Events } = require("discord.js");
const automodJoin = require("../lib/automodJoin");

module.exports = {
	name: Events.MessageCreate,
	description: "Cancels pending no-message join checks when a member speaks",

	async execute(client, message) {
		if (!message.guild || message.author?.bot) return;
		await automodJoin.markMessage(
			client.db?.prisma,
			message.guild.id,
			message.author.id,
			new Date(),
		);
	},
};
