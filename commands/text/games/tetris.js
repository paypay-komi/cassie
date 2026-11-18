const {
	COLORS,
	button,
	code,
	denyIfNotUser,
	embed,
	row,
} = require("../../../lib/games/gameKit");
const {
	SHAPES,
	createGame,
	hardDrop,
	move,
	render,
	rotate,
	step,
} = require("../../../lib/games/tetris");
const { ButtonStyle } = require("discord.js");

function renderPiece(type) {
	const shape = SHAPES[type];
	return shape.map((line) => line.map((cell) => (cell ? "█" : "·")).join("")).join("\n");
}

module.exports = {
	commandId: "3920e4d3-bc76-42ac-8736-dc49294acfec",
	name: "tetris",
	description: "Play Tetris with buttons.",
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		let game = createGame();
		let running = false;
		let paused = true;
		let ended = false;
		let timer = null;
		let ticking = false;

		function delay() {
			return Math.max(160, 750 - (game.level - 1) * 55);
		}

		function makeComponents() {
			const blocked = !running || paused || game.over || ended;
			return [
				row([
					button("tetris:left", "Left", ButtonStyle.Primary, { emoji: "⬅️", disabled: blocked }),
					button("tetris:rotate", "Rotate", ButtonStyle.Secondary, { emoji: "🔄", disabled: blocked }),
					button("tetris:right", "Right", ButtonStyle.Primary, { emoji: "➡️", disabled: blocked }),
				]),
				row([
					button("tetris:down", "Soft Drop", ButtonStyle.Primary, { emoji: "⬇️", disabled: blocked }),
					button("tetris:drop", "Hard Drop", ButtonStyle.Secondary, { emoji: "⏬", disabled: blocked }),
					button("tetris:pause", paused ? "Resume" : "Pause", ButtonStyle.Secondary, {
						disabled: !running || game.over || ended,
					}),
				]),
				row([
					button("tetris:start", running ? "New Game" : "Start", ButtonStyle.Success, { disabled: ended }),
					button("tetris:end", "End", ButtonStyle.Danger, { disabled: ended }),
				]),
			];
		}

		function makeEmbed() {
			let status = "Press **Start** to begin.";
			let color = COLORS.primary;
			if (ended) {
				status = "Game ended.";
				color = COLORS.neutral;
			} else if (game.over) {
				status = "Game over. Press **New Game** to try again.";
				color = COLORS.danger;
			} else if (paused && running) {
				status = "Paused.";
				color = COLORS.warning;
			} else if (running) {
				status = "Clear lines. Don't let the stack reach the top.";
				color = COLORS.success;
			}

			return embed("Tetris", `${status}\n${code(render(game), "text")}`, color)
				.addFields(
					{ name: "Score", value: String(game.score), inline: true },
					{ name: "Lines", value: String(game.lines), inline: true },
					{ name: "Level", value: String(game.level), inline: true },
					{ name: "Next", value: code(renderPiece(game.next), "text"), inline: true },
				);
		}

		const gameMessage = await message.reply({
			embeds: [makeEmbed()],
			components: makeComponents(),
		});

		async function update() {
			await gameMessage
				.edit({ embeds: [makeEmbed()], components: makeComponents() })
				.catch(() => {});
		}

		function schedule() {
			clearTimeout(timer);
			if (!running || paused || game.over || ended) return;
			timer = setTimeout(tick, delay());
		}

		async function tick() {
			if (ticking || !running || paused || game.over || ended) {
				schedule();
				return;
			}
			ticking = true;
			step(game);
			await update();
			ticking = false;
			schedule();
		}

		const collector = gameMessage.createMessageComponentCollector({
			time: 600000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("tetris:")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});

			const action = interaction.customId.split(":")[1];
			if (action === "start") {
				game = createGame();
				running = true;
				paused = false;
				ended = false;
				await update();
				schedule();
				return;
			}
			if (action === "end") {
				ended = true;
				running = false;
				paused = true;
				clearTimeout(timer);
				await update();
				collector.stop();
				return;
			}
			if (!running || ended || game.over) return;

			if (action === "pause") {
				paused = !paused;
				await update();
				schedule();
				return;
			}
			if (paused) return;

			if (action === "left") move(game, -1);
			else if (action === "right") move(game, 1);
			else if (action === "rotate") rotate(game);
			else if (action === "down") step(game);
			else if (action === "drop") hardDrop(game);
			else return;

			await update();
			schedule();
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				ended = true;
				running = false;
				clearTimeout(timer);
				await update();
			}
		});
	},
};
