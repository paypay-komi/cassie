const { PermissionsBitField, ChannelType } = require("discord.js");
const { parseSlowmode } = require("../../lib/slowmode");
const { say, ERR, OK } = require("../../lib/v2Panel");

module.exports = {
	commandId: "e046dca8-1f98-473f-9098-f95fbca58b39",
	name: "slowmode",
	description: "Set how slowly people can talk in a channel.",
	slash: false,
	category: {
		name: "Moderation",
		emoji: "🛡️",
		description: "Server management and administration.",
		order: 20,
	},
	requiredUserPermissions: [PermissionsBitField.Flags.ManageChannels],
	async execute(message, args) {
		const channel = message.mentions.channels.first() || message.channel;
		const token = args.find((arg) => !arg.startsWith("<#")) ?? "off";
		const seconds = parseSlowmode(token);
		if (seconds == null) {
			return message.reply(say("Usage: `slowmode 10s`, `slowmode 5`, or `slowmode off`. Max 6 hours.", ERR));
		}
		if (!channel?.isTextBased?.() || channel.type === ChannelType.GuildVoice) {
			return message.reply(say("Pick a text channel.", ERR));
		}
		await channel.setRateLimitPerUser(seconds, `Set by ${message.author.tag}`);
		if (seconds === 0) return message.reply(say(`Slowmode off in ${channel}.`, OK));
		return message.reply(say(`Slowmode in ${channel} is **${seconds}s**.`, OK));
	},
};
