const { ChannelType } = require("discord.js");
const {
	counterValue,
	editBudget,
	needsFullRoster,
	renderCounterName,
} = require("./counters");

async function refreshCounter(guild, counter) {
	const channel = guild.channels.cache.get(counter.channelId);
	if (!channel || channel.type !== ChannelType.GuildVoice) return false;
	const stats = {
		members: guild.memberCount,
		boosts: guild.premiumSubscriptionCount || 0,
		humans: 0,
		bots: 0,
		roleCount: 0,
	};
	if (needsFullRoster(counter.kind)) {
		if (counter.kind === "role") {
			stats.roleCount = guild.roles.cache.get(counter.roleId)?.members?.size || 0;
		} else {
			stats.bots = guild.members.cache.filter((member) => member.user.bot).size;
			stats.humans = Math.max(0, guild.memberCount - stats.bots);
		}
	}
	const value = counterValue(counter.kind, stats);
	if (value == null) return false;
	const name = renderCounterName(counter, value);
	if (channel.name.toLowerCase() === name.toLowerCase()) return false;
	if (!editBudget.can(channel.id)) return false;
	await channel.setName(name).catch(() => {});
	editBudget.mark(channel.id);
	return true;
}

async function refreshGuild(client, guildId) {
	const guild = client.guilds.cache.get(guildId);
	if (!guild) return;
	const rows = await client.db.prisma.statCounter.findMany({ where: { guildId } });
	for (const row of rows) {
		await refreshCounter(guild, row);
	}
}

module.exports = { refreshCounter, refreshGuild };
