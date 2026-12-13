const db = require("../../db");
const { cleanPost, renderConfession } = require("../../lib/suggestions");
const { buildMessage, buildPanel } = require("../../lib/v2Reply");

module.exports = {
	commandId: "3fade0b1-7ab6-4a72-ab35-5adb450aae70",
	name: "confess",
	aliases: ["confession"],
	description: "Post an anonymous confession.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},

	async execute(message, args) {
		const config = await db.prisma.confessionConfig.findUnique({
			where: { guildId: message.guildId },
		});
		if (!config?.enabled || !config.channelId) {
			return message.reply(buildMessage("Confessions are off. A manager can turn them on from the dashboard."));
		}
		const content = cleanPost(args.join(" "));
		if (!content) return message.reply(buildMessage("Write at least 10 characters."));
		const channel = message.guild.channels.cache.get(config.channelId);
		if (!channel?.isTextBased()) return message.reply(buildMessage("The confession channel is missing."));

		const updated = await db.prisma.confessionConfig.update({
			where: { guildId: message.guildId },
			data: { nextNumber: { increment: 1 } },
		});
		const number = updated.nextNumber - 1;
		const sent = await channel.send(buildPanel(renderConfession(number, content)));
		await db.prisma.confession.create({
			data: {
				guildId: message.guildId,
				number,
				authorId: message.author.id,
				content,
				messageId: sent.id,
			},
		});
		if (config.logChannelId) {
			const logChannel = message.guild.channels.cache.get(config.logChannelId);
			if (logChannel?.isTextBased()) {
				await logChannel.send({
					content: `Confession #${number} was posted by <@${message.author.id}>.`,
					allowedMentions: { parse: [] },
				}).catch(() => {});
			}
		}
		if (message.deletable) await message.delete().catch(() => {});
		if (channel.id !== message.channelId) {
			return message.author.send(`Confession **#${number}** was posted.`).catch(() => {});
		}
		return null;
	},
};
