// Cancel any pending "no message after joining" check when a member leaves.
const { Events } = require("discord.js");
const automodJoin = require("../lib/automodJoin");

module.exports = {
	name: Events.GuildMemberRemove,
	description: "Cancels pending join-time automod checks for departing members",

	async execute(client, member) {
		if (!member?.guild) return;
		await automodJoin.cancelCheck(
			client.db?.prisma,
			member.guild.id,
			member.id,
		);
	},
};
