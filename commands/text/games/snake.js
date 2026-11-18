const {
	COLORS,
	button,
	denyIfNotUser,
	embed,
	row,
} = require("../../../lib/games/gameKit");
const { createSnake, render, setDirection, step } = require("../../../lib/games/snake");
const { ButtonStyle } = require("discord.js");

module.exports = {
	commandId: "f3910461-a4af-4842-b74e-8e21c3a4101d",
	name: "snake",
	description: "Play Snake with buttons.",
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		let game = createSnake(10, 10);
		let started = false;
		let paused = true;
		let ended = false;

		function makeComponents() {
			const blocked = !started || paused || game.over || ended;
			return [
				row([button("snake:up", "Up", ButtonStyle.Primary, { emoji: "⬆️", disabled: blocked })]),
				row([
					button("snake:left", "Left", ButtonStyle.Primary, { emoji: "⬅️", disabled: blocked }),
					button("snake:pause", paused ? "Resume" : "Pause", ButtonStyle.Secondary, {
						disabled: !started || game.over || ended,
					}),
					button("snake:right", "Right", ButtonStyle.Primary, { emoji: "➡️", disabled: blocked }),
				]),
				row([button("snake:down", "Down", ButtonStyle.Primary, { emoji: "⬇️", disabled: blocked })]),
				row([
					button("snake:start", started ? "Restart" : "Start", ButtonStyle.Success, { disabled: ended }),
					button("snake:end", "End", ButtonStyle.Danger, { disabled: ended }),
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
				status = "You crashed. Press **Restart** to try again.";
				color = COLORS.danger;
			} else if (paused && started) {
				status = "Paused.";
				color = COLORS.warning;
			} else if (started) {
				status = "Use the arrow buttons to steer.";
				color = COLORS.success;
			}

			return embed("Snake", `${status}\n\`\`\`\n${render(game)}\n\`\`\``, color)
				.addFields(
					{ name: "Score", value: String(game.score), inline: true },
					{ name: "Length", value: String(game.snake.length), inline: true },
				);
		}

		const gameMessage = await message.reply({
			embeds: [makeEmbed()],
			components: makeComponents(),
		});

		const collector = gameMessage.createMessageComponentCollector({
			time: 600000,
		});

		async function update() {
			await gameMessage
				.edit({ embeds: [makeEmbed()], components: makeComponents() })
				.catch(() => {});
		}

		function startGame() {
			game = createSnake(10, 10);
			started = true;
			paused = false;
			ended = false;
		}

		const interval = setInterval(async () => {
			if (!started || paused || game.over || ended) return;
			step(game);
			await update();
		}, 900);

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("snake:")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});

			const action = interaction.customId.split(":")[1];
			if (action === "start") {
				startGame();
				await update();
				return;
			}
			if (action === "end") {
				ended = true;
				started = false;
				paused = true;
				clearInterval(interval);
				await update();
				collector.stop();
				return;
			}
			if (action === "pause") {
				if (!started || game.over) return;
				paused = !paused;
				await update();
				return;
			}

			const directions = {
				up: [0, -1],
				down: [0, 1],
				left: [-1, 0],
				right: [1, 0],
			};
			const direction = directions[action];
			if (!direction) return;
			setDirection(game, direction[0], direction[1]);
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				ended = true;
				clearInterval(interval);
				await update();
			}
		});
	},
};
