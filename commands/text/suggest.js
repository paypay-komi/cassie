const db = require("../../db");
const { cleanPost, renderSuggestion } = require("../../lib/suggestions");
const flow = require("../../lib/suggestionFlow");
const { buildMessage, buildPanel } = require("../../lib/v2Reply");

module.exports = {
	commandId: "b709d285-5bfd-42ab-960b-9ef0ba06fa49",
	name: "suggest",
	aliases: ["suggestion"],
	description: "Send a suggestion to the server's suggestion channel.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},

	async execute(message, args) {
		const config = await db.prisma.suggestionConfig.findUnique({
			where: { guildId: message.guildId },
		});
		if (!config?.enabled || !config.channelId) {
			return message.reply(buildMessage("Suggestions are off. A manager can turn them on from the dashboard."));
		}
		const content = cleanPost(args.join(" "));
		if (!content) return message.reply(buildMessage("Write at least 10 characters."));
		const channel = message.guild.channels.cache.get(config.channelId);
		if (!channel?.isTextBased()) return message.reply(buildMessage("The suggestion channel is missing."));

		const updated = await db.prisma.suggestionConfig.update({
			where: { guildId: message.guildId },
			data: { nextNumber: { increment: 1 } },
		});
		const number = updated.nextNumber - 1;
		const row = await db.prisma.suggestion.create({
			data: {
				guildId: message.guildId,
				number,
				authorId: message.author.id,
				content,
				channelId: channel.id,
			},
		});
		const sent = await channel.send(buildPanel(renderSuggestion(row, { up: 0, down: 0 }), flow.rows(row.id)));
		await db.prisma.suggestion.update({
			where: { id: row.id },
			data: { messageId: sent.id },
		});
		if (channel.id !== message.channelId) {
			return message.reply(buildMessage(`Suggestion **#${number}** is up.`));
		}
		return message.react("✅").catch(() => {});
	},
};
