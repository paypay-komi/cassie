const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "c3e206f4-8d91-4e53-9032-4b0c8f7e6d53",
	name: "list",
	parent: "keep",
	description: "List the messages you have kept in this server.",
	usage: "keep list",
	slash: false,

	async execute(message) {
		const rows = await db.prisma.keepsake.findMany({
			where: { guildId: message.guildId, userId: message.author.id },
			orderBy: { createdAt: "desc" },
			take: 10,
		});
		if (!rows.length) {
			return message.reply(buildMessage("You haven't kept anything here yet. Reply to a message with `c.keep`."));
		}
		const lines = rows.map((row, index) => {
			const link = `https://discord.com/channels/${row.guildId}/${row.channelId}/${row.messageId}`;
			const note = row.note ? `\n-# ${row.note}` : "";
			return `**${index + 1}.** ${row.excerpt}${note}\n${link}`;
		});
		return message.reply(buildMessage(["## Kept", ...lines, "\nForget one with `c.keep forget <number>`."].join("\n")));
	},
};
