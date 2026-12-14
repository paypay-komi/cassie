const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const crypto = require("crypto");
const runtime = require("./runtime");
const community = require("./community");
const { hop } = require("./kit");

async function run(message, args) {
		if (!message.guild) return message.reply(hop("This server command only works inside a server."));
		const action = (args[0] || "play").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "categories") {
			return message.reply(hop(`${Object.keys(community.TRIVIA).join(", ")}`, { egg: true }));
		}
		if (action === "board") {
			const categoryName = community.TRIVIA[args[1]] ? args[1] : null;
			const rows = await prisma.serveropsTriviaScore.findMany({
				where: { guildId: message.guildId, ...(categoryName ? { category: categoryName } : {}) },
				take: 50,
			});
			const board = community.triviaBoard(rows);
			if (!board.length) return message.reply(hop("The server board is empty. `trivia play` plants the first carrot."));
			return message.reply(hop(board.map((row, index) => `${index + 1}. <@${row.userId}> — ${row.score} ${row.category}`).join("\n"), { egg: true }));
		}
		const categoryName = community.TRIVIA[action] ? action : (community.TRIVIA[args[1]] ? args[1] : "anime");
		const question = community.triviaQuestion(categoryName, Math.floor(Math.random() * 3));
		const roundId = crypto.randomBytes(4).toString("hex");
		runtime.rememberRound(roundId, { userId: message.author.id, question });
		const buttons = new ActionRowBuilder().addComponents(question.choices.map((choice, index) => new ButtonBuilder()
			.setCustomId(`serverops:trivia:${roundId}:${index}`)
			.setLabel(choice.slice(0, 80))
			.setStyle(ButtonStyle.Secondary)));
		await message.reply({
			content: `**${question.category}**\n${question.q}`,
			components: [buttons],
			allowedMentions: { parse: [] },
		});
		return null;
}

module.exports = { run };
