const {
	button,
	denyIfNotUser,
	embed,
	row,
} = require("../../../lib/games/gameKit");
const {
	createGame,
	hardDrop,
	move,
	renderEmoji,
	rotate,
	step,
} = require("../../../lib/games/tetris");
const { ButtonStyle } = require("discord.js");

const INITIAL_DELAY_MS = 1500;
const ACCELERATION_STEP_MS = 100;
const MAX_DELAY_MS = 400;

function dropDelay(level) {
	return Math.max(MAX_DELAY_MS, INITIAL_DELAY_MS - ACCELERATION_STEP_MS * (level - 1));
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
		const game = createGame();
		let over = false;
		let timer = null;
		let ticking = false;

		function makeEmbed() {
			return embed("Tetris", renderEmoji(game), 0x0099ff).setFooter({
				text: `Level: ${game.level} | Lines Cleared: ${game.lines} | Delay: ${dropDelay(game.level)}`,
			});
		}

		function makeComponents() {
			return [
				row([
					button("tetris-rotate-left", "Rotate Left", ButtonStyle.Primary),
					button("tetris-move-left", "Move Left", ButtonStyle.Secondary),
					button("tetris-move-right", "Move Right", ButtonStyle.Secondary),
					button("tetris-rotate-right", "Rotate Right", ButtonStyle.Primary),
					button("tetris-move-down", "place", ButtonStyle.Danger, {
						emoji: "⬇️",
					}),
				]),
			];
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
			if (over || game.over) return;
			timer = setTimeout(tick, dropDelay(game.level));
		}

		async function tick() {
			if (ticking || over || game.over) return;
			ticking = true;
			step(game);
			if (game.over) over = true;
			await update();
			ticking = false;
			schedule();
		}

		const collector = gameMessage.createMessageComponentCollector({
			time: 600000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("tetris-")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});
			if (over || game.over) return;

			const action = interaction.customId;
			if (action === "tetris-move-left") move(game, -1);
			else if (action === "tetris-move-right") move(game, 1);
			else if (action === "tetris-rotate-left") rotate(game);
			else if (action === "tetris-rotate-right") rotate(game);
			else if (action === "tetris-move-down") hardDrop(game);
			else return;

			if (game.over) over = true;
			await update();
			schedule();
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				over = true;
				clearTimeout(timer);
				await update();
			}
		});

		schedule();
	},
};
