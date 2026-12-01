const {
	COLORS,
	button,
	code,
	denyIfNotUser,
	disableRows,
	embed,
	row,
} = require("../../../lib/games/gameKit");
const {
	addRandomTile,
	canMove,
	createBoard,
	hasWon,
	highestTile,
	move,
	renderBoard,
} = require("../../../lib/games/twenty48");
const { ButtonStyle } = require("discord.js");

module.exports = {
	commandId: "6fffdc32-74d8-4760-a817-3acf9851177b",
	name: "2048",
	description: "Play a game of 2048 with buttons.",
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		let board = createBoard(4);
		let score = 0;
		let won = false;
		let over = false;

		const upButton = button("2048:up", "Up", ButtonStyle.Primary, { emoji: "⬆️" });
		const leftButton = button("2048:left", "Left", ButtonStyle.Primary, { emoji: "⬅️" });
		const downButton = button("2048:down", "Down", ButtonStyle.Primary, { emoji: "⬇️" });
		const rightButton = button("2048:right", "Right", ButtonStyle.Primary, { emoji: "➡️" });
		const directionButtons = [upButton, leftButton, downButton, rightButton];

		const components = [
			row([upButton]),
			row([leftButton, downButton, rightButton]),
			row([
				button("2048:new", "New Game", ButtonStyle.Success),
				button("2048:end", "End", ButtonStyle.Danger),
			]),
		];

		function render() {
			const description = [
				code(renderBoard(board), "text"),
				won ? "You reached **2048**! Keep going for a higher score." : "",
				over ? "No moves left. Press **New Game** or **End**." : "",
			].filter(Boolean).join("\n");

			return embed("2048", description, over ? COLORS.danger : COLORS.primary)
				.addFields(
					{ name: "Score", value: String(score), inline: true },
					{ name: "Best Tile", value: String(highestTile(board)), inline: true },
				);
		}

		function setDirectionsDisabled(disabled) {
			for (const component of directionButtons) component.setDisabled(disabled);
		}

		const gameMessage = await message.reply({
			embeds: [render()],
			components,
		});

		const collector = gameMessage.createMessageComponentCollector({
			time: 300000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("2048:")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});

			if (interaction.customId === "2048:end") {
				over = true;
				disableRows(components);
				await gameMessage.edit({ embeds: [render()], components }).catch(() => {});
				collector.stop();
				return;
			}

			if (interaction.customId === "2048:new") {
				board = createBoard(4);
				score = 0;
				won = false;
				over = false;
				setDirectionsDisabled(false);
				await gameMessage.edit({ embeds: [render()], components }).catch(() => {});
				return;
			}

			if (over) return;

			const direction = interaction.customId.split(":")[1];
			const result = move(board, direction);
			if (!result.moved) return;

			board = result.board;
			score += result.gained;
			addRandomTile(board);
			if (!won && hasWon(board)) won = true;
			if (!canMove(board)) {
				over = true;
				setDirectionsDisabled(true);
			}

			await gameMessage.edit({ embeds: [render()], components }).catch(() => {});
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				disableRows(components);
				await gameMessage.edit({ embeds: [render()], components }).catch(() => {});
			}
		});
	},
};
