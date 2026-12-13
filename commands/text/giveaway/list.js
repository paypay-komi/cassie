const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "04d261c5-b2f5-4292-ab1c-4a15b4fd7df3",
	name: "list",
	parent: "giveaway",
	description: "List open giveaways in this server.",
	slash: false,

	async execute(message) {
		const rows = await db.prisma.giveaway.findMany({
			where: { guildId: message.guildId, ended: false },
			orderBy: { endsAt: "asc" },
			take: 10,
			include: { _count: { select: { entries: true } } },
		});
		if (!rows.length) return message.reply(buildMessage("No open giveaways."));
		const lines = ["## Open giveaways", ...rows.map((row) => {
			const ends = Math.floor(new Date(row.endsAt).getTime() / 1000);
			return `**${row.prize}** · ${row._count.entries} entries · <t:${ends}:R>\n\`${row.id}\``;
		})];
		return message.reply(buildMessage(lines.join("\n")));
	},
};
