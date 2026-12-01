const {
	COLORS,
	code,
	embed,
	formatDuration,
} = require("../../../lib/games/gameKit");
const {
	createGame,
	parseSquare,
	renderBoard,
	reveal,
	toggleFlag,
} = require("../../../lib/games/minesweeper");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

const DIFFICULTIES = {
	easy: { width: 9, height: 9, mines: 10 },
	medium: { width: 12, height: 12, mines: 25 },
	hard: { width: 16, height: 16, mines: 50 },
};

module.exports = {
	commandId: "089e6b63-7e29-4962-907b-cfc05c04e034",
	name: "minesweeper",
	description: "Play Minesweeper with text commands.",
	aliases: ["mines"],
	args: ArgsBuilder.create()
		.string("difficulty", { description: "easy, medium, or hard" }),
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message, args) {
		const difficulty = String(args[0] || "easy").toLowerCase();
		const config = DIFFICULTIES[difficulty] || DIFFICULTIES.easy;
		const mode = DIFFICULTIES[difficulty] ? difficulty : "easy";
		const game = createGame(config.width, config.height, config.mines);
		const startedAt = Date.now();
		let status = "Reveal with `r A5`, flag with `f A5`, or type `end`.";

		function flagCount() {
			return game.board.flat().filter((cell) => cell.flagged).length;
		}

		function makeEmbed() {
			return embed(
				"Minesweeper",
				`${status}\n${code(renderBoard(game, game.over), "text")}`,
				game.over ? (game.won ? COLORS.success : COLORS.danger) : COLORS.primary,
			).addFields(
				{ name: "Difficulty", value: mode, inline: true },
				{ name: "Mines", value: String(game.mineCount), inline: true },
				{ name: "Flags", value: String(flagCount()), inline: true },
				{ name: "Time", value: formatDuration(Date.now() - startedAt), inline: true },
			);
		}

		const gameMessage = await message.reply({ embeds: [makeEmbed()] });
		const collector = message.channel.createMessageCollector({
			filter: (msg) => msg.author.id === message.author.id && !msg.author.bot,
			time: 300000,
		});

		collector.on("collect", async (msg) => {
			const input = msg.content.trim();
			if (["end", "stop", "quit", "cancel"].includes(input.toLowerCase())) {
				collector.stop("ended");
				return;
			}

			const match = input.match(/^(?:([rf])\s*)?([a-z]\s*\d{1,2})$/i);
			if (!match) {
				status = "Use `r A5` to reveal, `f A5` to flag, or `end` to stop.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			const action = (match[1] || "r").toLowerCase();
			const square = parseSquare(match[2], game);
			if (!square) {
				status = "That square is outside the board.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			if (action === "f") {
				toggleFlag(game, square.x, square.y);
				status = "Reveal with `r A5`, flag with `f A5`, or type `end`.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			const result = reveal(game, square.x, square.y);
			if (result.hitMine) {
				status = "You hit a mine. Game over.";
			} else if (game.won) {
				status = `You cleared the board in **${formatDuration(Date.now() - startedAt)}**!`;
			} else {
				status = "Reveal with `r A5`, flag with `f A5`, or type `end`.";
			}

			await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
			if (game.over) collector.stop(game.won ? "won" : "lost");
		});

		collector.on("end", async (_, reason) => {
			if (reason === "ended") {
				status = "Game ended.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
			} else if (reason === "time") {
				status = "Game timed out.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
			}
		});
	},
};
