const {
	COLORS,
	code,
	embed,
	formatDuration,
	randomInt,
} = require("../../../lib/games/gameKit");
const {
	countEmpty,
	isComplete,
	isValidMove,
	makePuzzle,
	parseMove,
	renderBoard,
} = require("../../../lib/games/sudoku");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

module.exports = {
	commandId: "217a5775-6369-45d8-8e79-25cb2f153f25",
	name: "sudoku",
	description: "Solve a generated Sudoku puzzle with text moves.",
	args: ArgsBuilder.create()
		.integer("clues", { description: "Number of starting clues, 20-70" }),
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message, args) {
		const clues = Math.max(20, Math.min(70, Number.parseInt(args[0], 10) || 36));
		const { puzzle, solution } = makePuzzle(clues);
		const givens = puzzle.map((line) => line.map(Boolean));
		const startedAt = Date.now();
		let hints = 3;
		let over = false;
		let status = "Place a number with `A1 5`, `A1=5`, or `hint`. Type `end` to stop.";

		function makeEmbed() {
			return embed(
				"Sudoku",
				`${status}\n${code(renderBoard(puzzle), "text")}`,
				over ? COLORS.success : COLORS.primary,
			).addFields(
				{ name: "Empty", value: String(countEmpty(puzzle)), inline: true },
				{ name: "Hints", value: String(hints), inline: true },
				{ name: "Time", value: formatDuration(Date.now() - startedAt), inline: true },
			);
		}

		const gameMessage = await message.reply({ embeds: [makeEmbed()] });
		const collector = message.channel.createMessageCollector({
			filter: (msg) => msg.author.id === message.author.id && !msg.author.bot,
			time: 1800000,
		});

		collector.on("collect", async (msg) => {
			const input = msg.content.trim();
			const lower = input.toLowerCase();
			if (["end", "stop", "quit", "cancel"].includes(lower)) {
				over = true;
				status = "Game ended.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("ended");
				return;
			}
			if (over) return;

			if (lower === "hint") {
				const empty = [];
				for (let row = 0; row < 9; row++) {
					for (let col = 0; col < 9; col++) {
						if (!puzzle[row][col]) empty.push([row, col]);
					}
				}
				if (!hints) {
					status = "You are out of hints.";
				} else if (!empty.length) {
					status = "There are no empty cells left.";
				} else {
					const [row, col] = empty[randomInt(empty.length)];
					puzzle[row][col] = solution[row][col];
					hints--;
					status = `Hint placed at ${String.fromCharCode(65 + row)}${col + 1}.`;
					if (isComplete(puzzle)) {
						over = true;
						status = `Puzzle solved in **${formatDuration(Date.now() - startedAt)}**!`;
						collector.stop("won");
					}
				}
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			const move = parseMove(input);
			if (!move) {
				status = "Invalid move. Use `A1 5`, `A1=5`, `hint`, or `end`.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			if (givens[move.row][move.col]) {
				status = "That cell is one of the starting clues.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			if (!isValidMove(puzzle, move.row, move.col, move.value)) {
				status = `**${move.value}** conflicts with another number in that row, column, or box.`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			puzzle[move.row][move.col] = move.value;
			if (isComplete(puzzle)) {
				over = true;
				status = `Puzzle solved in **${formatDuration(Date.now() - startedAt)}**!`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("won");
				return;
			}

			status = "Nice. Keep going.";
			await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				over = true;
				status = "Game timed out.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
			}
		});
	},
};
