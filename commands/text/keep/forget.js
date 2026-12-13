const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "d4f31705-9ea2-4f64-a143-5c1d908f7e64",
	name: "forget",
	parent: "keep",
	description: "Forget one keepsake from your list.",
	usage: "keep forget <number>",
	slash: false,

	async execute(message, args) {
		const number = Number(args[0]);
		if (!Number.isInteger(number) || number < 1) {
			return message.reply(buildMessage("Usage: `c.keep forget <number>` from `c.keep list`."));
		}
		const rows = await db.prisma.keepsake.findMany({
			where: { guildId: message.guildId, userId: message.author.id },
			orderBy: { createdAt: "desc" },
			take: 10,
		});
		const row = rows[number - 1];
		if (!row) return message.reply(buildMessage("That number isn't on your list. Check `c.keep list`."));
		await db.prisma.keepsake.deleteMany({
			where: { id: row.id, userId: message.author.id },
		});
		return message.reply(buildMessage("Forgot it.", 0x57f287));
	},
};
