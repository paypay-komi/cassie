const db = require("../../db");
const { repReady, REP_COOLDOWN_MS } = require("../../lib/profile");
const { buildMessage } = require("../../lib/v2Reply");
const { time, TimestampStyles } = require("discord.js");

module.exports = {
	commandId: "5751ab4b-85bf-41a8-a661-187b069fe765",
	name: "rep",
	aliases: ["reputation"],
	description: "Give someone reputation. Once per person every 20 hours.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},

	async execute(message) {
		const target = message.mentions.users.first();
		if (!target) return message.reply(buildMessage("Mention someone to give them reputation."));
		if (target.bot || target.id === message.author.id) {
			return message.reply(buildMessage("Pick another person."));
		}
		const last = await db.prisma.reputationGift.findFirst({
			where: { guildId: message.guildId, fromId: message.author.id, toId: target.id },
			orderBy: { createdAt: "desc" },
		});
		const ready = repReady(last?.createdAt, Date.now(), REP_COOLDOWN_MS);
		if (!ready.ok) {
			return message.reply(buildMessage(`You can give them reputation again ${time(ready.next, TimestampStyles.RelativeTime)}.`));
		}
		await db.prisma.$transaction([
			db.prisma.reputationGift.create({
				data: { guildId: message.guildId, fromId: message.author.id, toId: target.id },
			}),
			db.prisma.memberProfile.upsert({
				where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
				create: { guildId: message.guildId, userId: target.id, reputation: 1 },
				update: { reputation: { increment: 1 } },
			}),
		]);
		return message.reply(buildMessage(`Gave **${target.username}** a reputation point.`));
	},
};
