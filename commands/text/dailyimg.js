const runtime = require("../../lib/serverops/runtime");
const community = require("../../lib/serverops/community");
const { buildMessage } = require("../../lib/v2Reply");
const { snowflake } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11d2",
	name: "dailyimg",
	aliases: ["nekoimg"],
	description: "Neko achievements earned in the server. They also sit on your profile.",
	slash: false,
	category: {
		name: "Automation",
		emoji: "⚙️",
		description: "Server automation, schedules, scripts, and community tools.",
		order: 26,
	},
	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const prisma = message.client.db.prisma;
		if ((args[0] || "").toLowerCase() === "list") {
			const lines = Object.entries(community.NEKOS).map(([key, neko]) => `**${neko.name}** — ${neko.detail} (\`${key}\`)`);
			return message.reply(buildMessage(lines.join("\n")));
		}
		const userId = snowflake(args[0]) || message.author.id;
		const rows = await prisma.serveropsAchievement.findMany({ where: { guildId: message.guildId, userId } });
		const line = community.formatNekos(rows.map((row) => row.key));
		await runtime.award(prisma, message.guildId, message.author.id, "first_hop").catch(() => {});
		if (!line) return message.reply(buildMessage("No nekos yet. Trivia, scripts, greetings, and giveaways leave a mark. They show on `profile` too."));
		return message.reply(buildMessage(`<@${userId}>\n${line}`));
	},
};
