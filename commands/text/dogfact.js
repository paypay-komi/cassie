const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { DOG_FACTS, pickFact } = require("../../lib/fun/text");

module.exports = {
	commandId: "d41a70c0-c8a7-460e-a9e5-b2bea6dc0818",
	name: "dogfact",
	aliases: ["dogfacts"],
	slash: false,
	description: "A dog fact. For a picture too, use c.animal dog.",
	category: CATEGORY,
	usage: "{prefix}dogfact",
	examples: ["{prefix}dogfact"],
	requiredBotPermissions: PERMS,
	execute(message) {
		return message.reply(say(`🐶 **Dog fact**\n${pickFact(DOG_FACTS, Math.random)}`));
	},
};
