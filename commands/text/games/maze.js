const { ButtonStyle } = require("discord.js");
const {
	button,
	code,
	denyIfNotUser,
	row,
} = require("../../../lib/games/gameKit");
const {
	canMove,
	findPath,
	generateMaze,
	normalizeSize,
	renderMaze,
	solved,
} = require("../../../lib/games/maze");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

function legacyDuration(ms) {
	const total = Math.max(0, Math.round(ms));
	if (total < 1) return "less then 1 ms";

	const millseconds = total % 1000;
	const totalSeconds = Math.floor(total / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	const parts = [];

	if (minutes) parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`);
	if (seconds) parts.push(`${seconds} second${seconds === 1 ? "" : "s"}`);
	if (millseconds) parts.push(`${millseconds} millsecond${millseconds === 1 ? "" : "s"}`);
	return parts.join("\n");
}

module.exports = {
	commandId: "10656a20-db66-45be-a071-fea5e7ca2249",
	name: "maze",
	description: "Generate a maze and escape it with movement buttons.",
	args: ArgsBuilder.create()
		.integer("width", { description: "Maze width, 7-41" })
		.integer("height", { description: "Maze height, 7-41" }),
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory"],
	async execute(message, args) {
		const width = normalizeSize(args[0], 21);
		const height = normalizeSize(args[1], 21);

		let maze = generateMaze(width, height);
		let position = [...maze.start];
		let moves = 0;
		let startedAt = Date.now();
		let movement = "single";
		let showPath = false;
		let path = null;
		let won = false;

		function renderContent(extra = "") {
			const start = Date.now();
			const map = renderMaze(maze, position, showPath ? path : null);
			const rendered = `**Maze rendered in ${legacyDuration(Date.now() - start)}!**\n${map}`;
			return `${code(rendered, "plaintext")}${extra ? `\n\n${extra}` : ""}`;
		}

		function makeComponents() {
			return [
				row([
					button("maze:blank:1", "\u200B", ButtonStyle.Secondary, { disabled: true }),
					button("maze:up", "", ButtonStyle.Primary, { emoji: "⬆️" }),
					button("maze:blank:2", "\u200B", ButtonStyle.Secondary, { disabled: true }),
				]),
				row([
					button("maze:left", "", ButtonStyle.Primary, { emoji: "⬅️" }),
					button("maze:down", "", ButtonStyle.Primary, { emoji: "⬇️" }),
					button("maze:right", "", ButtonStyle.Primary, { emoji: "➡️" }),
				]),
				row([
					button("maze:new", "New Maze", ButtonStyle.Danger),
					button("maze:toggle", "Toggle Movement Type (single or max)", ButtonStyle.Secondary),
					button("maze:path", "show/unshow the path to the exit (will take a bit)", ButtonStyle.Danger),
				]),
			];
		}

		async function update(extra = "") {
			await gameMessage
				.edit({ content: renderContent(extra), components: makeComponents() })
				.catch(() => {});
		}

		function reset() {
			maze = generateMaze(width, height);
			position = [...maze.start];
			moves = 0;
			startedAt = Date.now();
			showPath = false;
			path = null;
			won = false;
		}

		function move(dx, dy) {
			if (won) return false;

			if (movement === "single") {
				const next = [position[0] + dx, position[1] + dy];
				if (!canMove(maze, next[0], next[1])) return false;
				position = next;
				moves++;
			} else {
				let steps = 0;
				let x = position[0];
				let y = position[1];
				while (canMove(maze, x + dx, y + dy)) {
					x += dx;
					y += dy;
					steps++;
				}
				if (!steps) return false;
				position = [x, y];
				moves += steps;
			}

			if (showPath) path = findPath(maze, position);
			if (solved(maze, position)) won = true;
			return true;
		}

		const gameMessage = await message.reply({
			content: renderContent(),
			components: makeComponents(),
		});

		const collector = gameMessage.createMessageComponentCollector({
			time: 30 * 60 * 1000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("maze:")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});

			const action = interaction.customId.split(":")[1];

			if (action === "new") {
				reset();
				await update();
				return;
			}

			if (action === "toggle") {
				movement = movement === "single" ? "multi" : "single";
				await update();
				return;
			}

			if (action === "path") {
				showPath = !showPath;
				if (showPath) path = findPath(maze, position);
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

			if (!move(...direction)) return;

			if (won) {
				await update(
					`You finished in ${legacyDuration(Date.now() - startedAt)}\n and ${moves} moves!`,
				);
				return;
			}

			await update();
		});
	},
};
