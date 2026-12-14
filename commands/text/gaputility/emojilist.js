const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runEmojiList } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "9c1282d3-ff49-42c3-ab17-57fcb63528c1",
	name: "emojilist",
	aliases: ["hopemojis"],
	description: "List this server's custom emoji.",
	dm: false,
	run: runEmojiList,
});
