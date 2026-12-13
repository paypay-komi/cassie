const db = require("../../db");
const { say, ERR, OK } = require("../../lib/v2Panel");

module.exports = {
	commandId: "73105984-4b02-4cd0-91a9-68eeeba14192",
	name: "block",
	description: "Stop action commands between you and someone.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},
	async execute(message, args) {
		if ((args[0] || "").toLowerCase() === "list" || !message.mentions.users.size) {
			const rows = await db.prisma.actionBlock.findMany({
				where: { OR: [{ userId: message.author.id }, { blockedId: message.author.id }] },
				take: 20,
			});
			if (!rows.length) return message.reply(say("You have no action blocks. `block @user` adds one."));
			const lines = rows.map((row) => {
				const other = row.userId === message.author.id ? row.blockedId : row.userId;
				return `<@${other}>`;
			});
			return message.reply(say(["## Action blocks", ...lines].join("\n")));
		}
		const target = message.mentions.users.first();
		if (!target || target.id === message.author.id || target.bot) {
			return message.reply(say("Mention another person.", ERR));
		}
		await db.prisma.actionBlock.upsert({
			where: { userId_blockedId: { userId: message.author.id, blockedId: target.id } },
			create: { userId: message.author.id, blockedId: target.id },
			update: {},
		});
		return message.reply(say(`Action commands between you and **${target.username}** are off. \`unblock @user\` undoes it.`, OK));
	},
};
