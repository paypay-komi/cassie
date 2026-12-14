const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { plain, shipScore, shipVerdict } = require("../../lib/fun/text");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];

module.exports = {
	commandId: "d79a2517-e193-461b-aba0-82845151b0e0",
	name: "ship",
	aliases: ["lovemeter"],
	slash: false,
	description: "Measure compatibility between two names.",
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
				return message.reply(buildMessage("Mention two people, one user, or two names split by `|`.", ACCENT));
			}
			left = parts[0];
			right = parts[1];
		}
		const score = shipScore(left, right);
		return message.reply(buildMessage(`**${left}** × **${right}**\n**${score}%** — ${shipVerdict(score)}`, ACCENT));
	},
};
