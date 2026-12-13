const db = require("../../db");
const { buildMessage } = require("../../lib/v2Reply");

module.exports = {
	commandId: "c6b14b72-b109-4fac-8ab0-afb9b8a55935",
	name: "unblock",
	description: "Allow action commands with someone again.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},
	async execute(message) {
		const target = message.mentions.users.first();
		if (!target) return message.reply(buildMessage("Mention the person to unblock."));
		await db.prisma.actionBlock.deleteMany({
			where: {
				OR: [
					{ userId: message.author.id, blockedId: target.id },
					{ userId: target.id, blockedId: message.author.id },
				],
			},
		});
		return message.reply(buildMessage(`Action commands with **${target.username}** are allowed again.`));
	},
};
