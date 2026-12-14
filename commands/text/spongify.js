const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { spongify } = require("../../lib/fun/text");

module.exports = {
	commandId: "2dc4bf44-8894-43b7-b921-20ee93e97c06",
	name: "spongify",
	aliases: ["spongecase"],
	slash: false,
	description: "Turn text into bouncy alternating letters.",
	category: CATEGORY,
	usage: "{prefix}spongify hello burrow",
	examples: ["{prefix}spongify carrots please"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const text = args.join(" ").trim();
		if (!text) return message.reply(say("🥕 Give me some words to spongify. `c.spongify hello burrow`"));
		if (text.length > 400) return message.reply(say("That's a lot of letters. Keep it under 400 characters."));
		return message.reply(say(spongify(text)));
	},
};
