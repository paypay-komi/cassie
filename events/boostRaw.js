const { Events } = require("discord.js");
const { processMemberUpdate } = require("../lib/boost");
const { getLogger } = require("../lib/logger");

const log = getLogger("Boosts");

module.exports = {
	name: Events.Raw,
	async execute(client, packet) {
		if (packet?.t !== "GUILD_MEMBER_UPDATE") return;
		const data = packet.d;
		if (!data?.guild_id || !data?.user?.id) return;
		if (!Object.prototype.hasOwnProperty.call(data, "premium_since")) {
			return;
		}

		const guild = client.guilds.cache.get(data.guild_id);
		if (!guild) return;

		const cached = guild.members.cache.get(data.user.id);
		const oldPremium = cached?.premiumSince?.getTime() ?? null;
		const newPremium = data.premium_since
			? Date.parse(data.premium_since)
			: null;
		if (cached && oldPremium === newPremium) return;

		const member = await guild.members
			.fetch(data.user.id)
			.catch(() => null);
		if (!member || member.user?.bot) return;

		try {
			await processMemberUpdate({
				client,
				guild,
				member,
				source: "raw",
			});
		} catch (err) {
			log.error(
				`Raw boost update failed for ${member.id} in ${guild.id}: ${err.message}`,
			);
		}
	},
};
