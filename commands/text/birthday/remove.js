const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "3bf4817d-c3b1-4d41-a68f-63f35a72fb1f",
	name: "remove",
	description: "Remove your saved birthday",
	aliases: ["clear", "delete", "unset"],
	parent: "birthday",

	async execute(message) {
		const result = await db.prisma.userBirthday.deleteMany({
			where: { userId: message.author.id },
		});
		return message.reply(
			buildMessage(
				result.count ? "Your birthday has been removed." : "You don't have a birthday saved.",
				result.count ? 0x57f287 : 0xed4245,
			),
		);
	},
};
