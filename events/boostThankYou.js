const { Events } = require("discord.js");
const { processMemberUpdate } = require("../lib/boost");
const { getLogger } = require("../lib/logger");

const log = getLogger("Boosts");

module.exports = {
	name: Events.GuildMemberUpdate,
	async execute(client, oldMember, newMember) {
		if (!newMember?.guild || newMember.user?.bot) return;
		const oldPremium = oldMember?.premiumSince?.getTime() ?? null;
		const newPremium = newMember?.premiumSince?.getTime() ?? null;
		if (oldPremium === newPremium) return;
		try {
			await processMemberUpdate({
				client,
				guild: newMember.guild,
				member: newMember,
				source: "high_level",
			});
		} catch (err) {
			log.error(
				`High-level boost update failed for ${newMember.id} in ${newMember.guild.id}: ${err.message}`,
			);
		}
	},
};
