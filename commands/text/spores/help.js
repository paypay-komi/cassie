const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "c4932cac-0e50-41b0-b0ba-3685b7b6fd82",
	name: "help",
	description: "What the spores do",
	parent: "spores",

	async execute(message) {
		return message.reply(
			buildMessage(
				[
					"## 🍄 spores",
					"**x-link fix**: a plain x.com / twitter.com link in an x-fix channel is reposted as an embed-friendly link, crediting the poster. The poster gets an undo button. Mods turn a channel on with `c.spores xfix`.",
					"**emote echo**: post a hug/pat emote and i offer an **echo** button that sends the emote back. Never fires on its own.",
					"**panel**: `c.spores panel` (or `/spores panel`) posts one-tap buttons: hug someone, random emote, toggle x-fix, help.",
				].join("\n"),
				0x5865f2,
			),
		);
	},
};
