const db = require("../../../db");
const rankCard = require("../../../lib/rankCard");
const { buildMessage } = require("../../../lib/v2Reply");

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
			return message.reply(buildMessage(`Your rank card accent is \`${rankCard.accentHex(accent)}\`.`));
		}
		if (raw === "reset") {
			await rankCard.resetAccent(db.prisma, message.author.id);
			return message.reply(buildMessage("Rank card accent reset."));
		}
		const color = rankCard.parseAccent(args[0]);
		if (color == null) {
			return message.reply(buildMessage("Use a hex color like `#f2a7c3`, or `card reset`."));
		}
		await rankCard.setAccent(db.prisma, message.author.id, color);
		return message.reply(buildMessage(`Accent set to \`${rankCard.accentHex(color)}\`.`));
	},
};
