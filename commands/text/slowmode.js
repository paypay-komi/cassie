const { PermissionsBitField, ChannelType } = require("discord.js");
const { parseSlowmode } = require("../../lib/slowmode");
const { buildMessage } = require("../../lib/v2Reply");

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
			return message.reply(buildMessage("Usage: `slowmode 10s`, `slowmode 5`, or `slowmode off`. Max 6 hours."));
		}
		if (!channel?.isTextBased?.() || channel.type === ChannelType.GuildVoice) {
			return message.reply(buildMessage("Pick a text channel."));
		}
		await channel.setRateLimitPerUser(seconds, `Set by ${message.author.tag}`);
		if (seconds === 0) return message.reply(buildMessage(`Slowmode off in ${channel}.`));
		return message.reply(buildMessage(`Slowmode in ${channel} is **${seconds}s**.`));
	},
};
