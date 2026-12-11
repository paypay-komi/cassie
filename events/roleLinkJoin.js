const { Events } = require("discord.js");
const { syncMemberRoleLinks } = require("../lib/roleLinks");

module.exports = {
	name: Events.GuildMemberAdd,

	async execute(client, member) {
		await syncMemberRoleLinks(member.guild, member).catch(() => {});
	},
};