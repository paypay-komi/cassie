const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { plain, shipScore, shipVerdict } = require("../../lib/fun/text");

module.exports = {
	commandId: "d79a2517-e193-461b-aba0-82845151b0e0",
	name: "ship",
	aliases: ["lovemeter"],
	slash: false,
	description: "Measure how two bunnies hop together.",
	category: CATEGORY,
	usage: "{prefix}ship @user | or two names",
	examples: ["{prefix}ship @Cassie @friend", "{prefix}ship clover | thistle"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const users = [...(message.mentions?.users?.values?.() || [])];
		let left;
		let right;
		if (users.length >= 2) {
			left = users[0].username;
			right = users[1].username;
		} else if (users.length === 1) {
			left = message.author.username;
			right = users[0].username;
		} else {
			const parts = args.join(" ").split("|").map((part) => plain(part, 40)).filter(Boolean);
			if (parts.length < 2) {
				return message.reply(say("🥕 Mention two bunnies, one bunny, or two names split by `|`."));
			}
			left = parts[0];
			right = parts[1];
		}
		const score = shipScore(left, right);
		return message.reply(say(`🐰 **${left}** × **${right}**\n**${score}%** — ${shipVerdict(score)}`));
	},
};
