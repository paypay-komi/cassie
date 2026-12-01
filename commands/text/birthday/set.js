const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const birthday = require("../../../lib/birthday");

module.exports = {
	commandId: "cbe1c4cf-e3cc-45c4-9446-b427cce3abe1",
	name: "set",
	description: "Save your birthday",
	usage: "birthday set MM/DD",
	parent: "birthday",
	aliases: ["save", "add"],

	async execute(message, args) {
		const parsed = birthday.parseBirthday(args.join(" ").trim());
		if (!parsed) {
			return message.reply(
				buildMessage(
					"Give your birthday as `MM/DD` (e.g. `birthday set 04/27`) or a month name like `April 27`.",
				),
			);
		}
		await db.prisma.userBirthday.upsert({
			where: { userId: message.author.id },
			create: {
				userId: message.author.id,
				month: parsed.month,
				day: parsed.day,
			},
			update: { month: parsed.month, day: parsed.day },
		});
		return message.reply(
			buildMessage(
				`Saved your birthday: **${birthday.formatBirthday(parsed.month, parsed.day)}**.`,
				0x57f287,
			),
		);
	},
};
