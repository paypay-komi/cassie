const db = require("../../../db");
const rankCard = require("../../../lib/rankCard");
const { say, ERR, OK } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "a506af49-e65c-483f-9394-edb2c549c032",
	name: "card",
	parent: "levels",
	description: "Set the accent color on your rank card.",
	dmUse: false,

	async execute(message, args) {
		const raw = (args[0] || "show").toLowerCase();
		if (raw === "show") {
			const accent = await rankCard.getAccent(db.prisma, message.author.id);
			return message.reply(say(`Your rank card accent is \`${rankCard.accentHex(accent)}\`.`));
		}
		if (raw === "reset") {
			await rankCard.resetAccent(db.prisma, message.author.id);
			return message.reply(say("Rank card accent reset.", OK));
		}
		const color = rankCard.parseAccent(args[0]);
		if (color == null) {
			return message.reply(say("Use a hex color like `#f2a7c3`, or `card reset`.", ERR));
		}
		await rankCard.setAccent(db.prisma, message.author.id, color);
		return message.reply(say(`Accent set to \`${rankCard.accentHex(color)}\`.`, OK));
	},
};
