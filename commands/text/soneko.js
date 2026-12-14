const runtime = require("../../lib/serverops/runtime");
const community = require("../../lib/serverops/community");
const { category, hop, snowflake } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11d2",
	name: "soneko",
	aliases: ["pawneko"],
	description: "Neko achievements earned in the burrow. They also sit on your profile.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const prisma = message.client.db.prisma;
		if ((args[0] || "").toLowerCase() === "list") {
			const lines = Object.entries(community.NEKOS).map(([key, neko]) => `**${neko.name}** — ${neko.detail} (\`${key}\`)`);
			return message.reply(hop(lines.join("\n"), { egg: true }));
		}
		const userId = snowflake(args[0]) || message.author.id;
		const rows = await prisma.serveropsAchievement.findMany({ where: { guildId: message.guildId, userId } });
		const line = community.formatNekos(rows.map((row) => row.key));
		await runtime.award(prisma, message.guildId, message.author.id, "first_hop").catch(() => {});
		if (!line) return message.reply(hop("🥕 No nekos yet. Trivia, scripts, greetings, and giveaways leave a pawprint. They show on `profile` too.", { egg: true }));
		return message.reply(hop(`🐰 <@${userId}>\n${line}`, { egg: true }));
	},
};
