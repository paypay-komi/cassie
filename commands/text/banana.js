const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { bananaCm, bananaLine } = require("../../lib/fun/text");

module.exports = {
	commandId: "4a2c69df-ce05-4621-90fd-0f7fdf4bde34",
	name: "banana",
	aliases: ["bananameasure"],
	slash: false,
	description: "A steady, silly banana measure for a bunny.",
	category: CATEGORY,
	usage: "{prefix}banana [@user]",
	examples: ["{prefix}banana", "{prefix}banana @friend"],
	requiredBotPermissions: PERMS,
	execute(message) {
		const target = message.mentions?.users?.first?.() || message.author;
		const cm = bananaCm(target.id);
		return message.reply(say(`🍌 **${target.username}** measures **${cm}cm**. That's ${bananaLine(cm)}`));
	},
};
