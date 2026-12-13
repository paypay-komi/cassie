const { time, TimestampStyles } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");

module.exports = {
	commandId: "e18c95e5-8a95-4eb5-a370-4346076b56d6",
	name: "roleinfo",
	aliases: ["ri"],
	description: "Show information about a role.",
	slash: false,
	dmUse: false,
	category: {
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	},
	async execute(message) {
		const role = message.mentions.roles.first();
		if (!role) return message.reply(buildMessage("Mention a role."));
		const lines = [
			`## ${role.name}`,
			`**Id:** \`${role.id}\``,
			`**Color:** ${role.hexColor}`,
			`**Members:** ${role.members.size}`,
			`**Position:** ${role.position}`,
			`**Hoisted:** ${role.hoist ? "yes" : "no"}`,
			`**Mentionable:** ${role.mentionable ? "yes" : "no"}`,
			`**Created:** ${time(role.createdAt, TimestampStyles.RelativeTime)}`,
		];
		return message.reply(buildMessage(lines.join("\n")));
	},
};
