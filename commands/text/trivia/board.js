const community = require("../../../lib/serverops/community");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11d1",
	name: "board",
	parent: "trivia",
	description: "Show the trivia board.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const prisma = message.client.db.prisma;
		const categoryName = community.TRIVIA[args[0]] ? args[0] : null;
		const rows = await prisma.serveropsTriviaScore.findMany({
			where: { guildId: message.guildId, ...(categoryName ? { category: categoryName } : {}) },
			take: 50,
		});
		const board = community.triviaBoard(rows);
		if (!board.length) return message.reply(buildMessage("The server board is empty. `trivia play` starts the first game."));
		return message.reply(buildMessage(board.map((row, index) => `${index + 1}. <@${row.userId}> — ${row.score} ${row.category}`).join("\n")));
	},
};
