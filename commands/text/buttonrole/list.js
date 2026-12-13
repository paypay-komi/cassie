const db = require("../../../db");
const { say } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "f8ea0843-26b9-4154-82a1-de66b009bfa4",
	name: "list",
	parent: "buttonrole",
	description: "List button role menus.",
	slash: false,
	async execute(message) {
		const rows = await db.prisma.buttonRolePanel.findMany({
			where: { guildId: message.guildId },
			include: { entries: true },
			orderBy: { createdAt: "desc" },
			take: 15,
		});
		if (!rows.length) return message.reply(say("No button role menus yet."));
		const lines = rows.map((row) => `<#${row.channelId}> · ${row.mode} · ${row.entries.length} roles · \`${row.messageId}\``);
		return message.reply(say(["## Button roles", ...lines].join("\n")));
	},
};
