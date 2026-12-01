const { Events } = require("discord.js");
const { handleMemberLeave } = require("../lib/boost");
const { getLogger } = require("../lib/logger");

const log = getLogger("Boosts");

module.exports = {
	name: Events.GuildMemberRemove,
	async execute(client, member) {
		if (!member?.guild || member.user?.bot) return;
		try {
			await handleMemberLeave({
				client,
				guild: member.guild,
				userId: member.id,
			});
		} catch (err) {
			log.error(
				`Boost leave handling failed for ${member.id} in ${member.guild.id}: ${err.message}`,
			);
		}
	},
};
