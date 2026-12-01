const db = require("../../../db");
const { buildMessage, buildMessageBlocks } = require("../../../lib/v2Reply");
const birthday = require("../../../lib/birthday");

module.exports = {
	commandId: "5c067f9a-052e-4ca7-a6f4-bf704ba318d9",
	name: "upcoming",
	description: "Show upcoming member birthdays in this server",
	aliases: ["next", "list"],
	parent: "birthday",
	dmUse: false,

	async execute(message) {
		const guild = message.guild;
		if (!guild) return;

		const memberIds = new Set(guild.members.cache.keys());
		const rows = await db.prisma.userBirthday.findMany();
		const now = new Date();
		const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
		const upcoming = [];
		for (const b of rows) {
			if (!memberIds.has(b.userId)) continue;
			let next = Date.UTC(now.getUTCFullYear(), b.month - 1, b.day);
			if (next < today) next = Date.UTC(now.getUTCFullYear() + 1, b.month - 1, b.day);
			const days = Math.round((next - today) / 86400000);
			if (days <= 60) {
				const member = guild.members.cache.get(b.userId);
				upcoming.push({ name: member?.displayName || b.userId, month: b.month, day: b.day, days });
			}
		}
		upcoming.sort((a, b) => a.days - b.days);

		if (!upcoming.length) {
			return message.reply(
				buildMessage("No birthdays in the next 60 days. Save yours with `birthday set MM/DD`."),
			);
		}

		const blocks = ["**Upcoming birthdays**"];
		for (const u of upcoming.slice(0, 15)) {
			const when = u.days === 0 ? "**today** 🎂" : `in ${u.days} day${u.days === 1 ? "" : "s"}`;
			blocks.push(`• **${u.name}** — ${birthday.formatBirthday(u.month, u.day)} (${when})`);
		}
		return message.reply(buildMessageBlocks(blocks, 0xeb459e));
	},
};
