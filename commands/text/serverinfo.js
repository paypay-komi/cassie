const { time, TimestampStyles, ChannelType } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");

module.exports = {
	commandId: "7f48cf2c-af39-4951-9a3b-ede465ebf153",
	name: "serverinfo",
	aliases: ["si", "guildinfo"],
	description: "Show information about this server.",
	slash: false,
	dmUse: false,
	category: {
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	},
	async execute(message) {
		const guild = message.guild;
		const owner = await guild.fetchOwner().catch(() => null);
		const channels = guild.channels.cache;
		const text = channels.filter((ch) => ch.type === ChannelType.GuildText).size;
		const voice = channels.filter((ch) => ch.type === ChannelType.GuildVoice).size;
		const lines = [
			`## ${guild.name}`,
			`**Id:** \`${guild.id}\``,
			`**Owner:** ${owner ? owner.user.tag : "Unknown"}`,
			`**Created:** ${time(guild.createdAt, TimestampStyles.RelativeTime)}`,
			`**Members:** ${guild.memberCount.toLocaleString()}`,
			`**Boosts:** ${guild.premiumSubscriptionCount || 0} (tier ${guild.premiumTier})`,
			`**Channels:** ${text} text · ${voice} voice`,
			`**Roles:** ${guild.roles.cache.size}`,
		];
		return message.reply(buildMessage(lines.join("\n")));
	},
};
