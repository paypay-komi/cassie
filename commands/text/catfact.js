const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { CAT_FACTS, pickFact } = require("../../lib/fun/text");

module.exports = {
	commandId: "0e630981-fde0-41c1-a5fd-99363379e6f5",
	name: "catfact",
	aliases: ["catfacts"],
	slash: false,
	description: "A cat fact, delivered with a hop. Pictures stay on c.animal cat.",
	category: CATEGORY,
	usage: "{prefix}catfact",
	examples: ["{prefix}catfact"],
	requiredBotPermissions: PERMS,
	execute(message) {
		return message.reply(say(`🐱 **Cat fact**\n${pickFact(CAT_FACTS, Math.random)}`));
	},
};
