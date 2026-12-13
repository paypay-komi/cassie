const { time, TimestampStyles } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "05899a1f-29e4-414b-b3b8-f7f49cfe9241",
	name: "userinfo",
	description: "Get information about a member.",
	aliases: ["useri", "ui", "personinfo", "whois"],
	dmUse: false,
	category: {
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	},
	async execute(message) {
		const target = message.mentions.members.first() || message.member;
		if (!target) return message.reply(buildMessage("Mention a member in this server."));
		const roles = target.roles.cache
			.filter((role) => role.id !== message.guild.id)
			.sort((a, b) => b.position - a.position)
			.map((role) => role.toString());
		const roleLine = roles.length ? roles.slice(0, 20).join(" ") : "None";
		const extra = roles.length > 20 ? `\n+${roles.length - 20} more` : "";
		const lines = [
			`## ${target.displayName}`,
			`**User:** ${target.user.tag}`,
			`**Id:** \`${target.id}\``,
			`**Joined Discord:** ${time(target.user.createdAt, TimestampStyles.RelativeTime)}`,
			target.joinedAt ? `**Joined server:** ${time(target.joinedAt, TimestampStyles.RelativeTime)}` : null,
			`**Roles:** ${roleLine}${extra}`,
		].filter(Boolean);
		return message.reply(buildMessage(lines.join("\n")));
	},
};
