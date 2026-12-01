const { Events } = require("discord.js");
const { processMemberUpdate } = require("../lib/boost");
const { getLogger } = require("../lib/logger");

const log = getLogger("Boosts");

module.exports = {
	name: Events.GuildMemberAdd,
	async execute(client, member) {
		if (!member?.guild || member.user?.bot || !member.premiumSince) return;
		try {
			await processMemberUpdate({
				client,
				guild: member.guild,
				member,
				source: "member_add",
			});
		} catch (err) {
			log.error(
				`Boost reconcile on join failed for ${member.id} in ${member.guild.id}: ${err.message}`,
			);
		}
	},
};
