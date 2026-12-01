const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const birthday = require("../../../lib/birthday");

module.exports = {
	commandId: "cd8cfbea-eb66-463b-a501-67e17260713a",
	name: "show",
	description: "Show your saved birthday",
	aliases: ["get", "mine"],
	parent: "birthday",

	async execute(message) {
		const row = await db.prisma.userBirthday.findUnique({
			where: { userId: message.author.id },
		});
		if (!row) {
			return message.reply(
				buildMessage(
					"You haven't saved a birthday yet. Use `birthday set MM/DD` (e.g. `birthday set 04/27`).",
				),
			);
		}
		return message.reply(
			buildMessage(
				`Your birthday is **${birthday.formatBirthday(row.month, row.day)}**.`,
				0x57f287,
			),
		);
	},
};
