const {
	COLORS,
	code,
	embed,
	formatDuration,
	shuffle,
} = require("../../../lib/games/gameKit");
const { WORDS } = require("../../../lib/words");
const { generateGrid, renderGrid } = require("../../../lib/games/wordsearch");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

module.exports = {
	commandId: "d92e54b7-aa3c-461a-a4ff-898e5df08f59",
	name: "wordsearch",
	description: "Find hidden words in a generated word search.",
	aliases: ["wordhunt"],
	args: ArgsBuilder.create()
		.integer("size", { description: "Grid size, 10-16" }),
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message, args) {
		const size = Math.max(10, Math.min(16, Number.parseInt(args[0], 10) || 12));
		const candidates = shuffle(
			[...new Set(
				WORDS
					.map((word) => word.trim().toUpperCase())
					.filter((word) => /^[A-Z]{4,12}$/.test(word)),
			)],
		).slice(0, 10);
		const game = generateGrid(candidates, size);
		const words = game.words;
		const found = new Set();
		const startedAt = Date.now();
		let over = false;
		let status = "Type a word when you find it. Type `end` to stop.";

		function makeEmbed() {
			const list = words
				.map((word) => `${found.has(word) ? "☑" : "☐"} ${word}`)
				.join("  ");
			return embed(
				"Word Search",
				`${status}\n${code(renderGrid(game.grid), "text")}\n${list}`,
				over ? COLORS.success : COLORS.primary,
			).addFields(
				{ name: "Found", value: `${found.size} / ${words.length}`, inline: true },
				{ name: "Time", value: formatDuration(Date.now() - startedAt), inline: true },
			);
		}

		const gameMessage = await message.reply({ embeds: [makeEmbed()] });
		const collector = message.channel.createMessageCollector({
			filter: (msg) => msg.author.id === message.author.id && !msg.author.bot,
			time: 600000,
		});

		collector.on("collect", async (msg) => {
			const input = msg.content.trim().toUpperCase();
			if (input === "END" || input === "STOP" || input === "QUIT") {
				over = true;
				status = "Game ended.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("ended");
				return;
			}
			if (over) return;

			if (!words.includes(input)) {
				status = "That word is not in this puzzle.";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}
			if (found.has(input)) {
				status = `You already found **${input}**.`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			found.add(input);
			status = `Found **${input}**!`;
			if (found.size === words.length) {
				over = true;
				status = `You found every word in **${formatDuration(Date.now() - startedAt)}**!`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("won");
				return;
			}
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
