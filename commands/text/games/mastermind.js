const {
	COLORS,
	code,
	embed,
	formatDuration,
} = require("../../../lib/games/gameKit");
const {
	COLORS: PEGS,
	createCode,
	feedback,
	parseGuess,
	renderCode,
	renderGuess,
} = require("../../../lib/games/mastermind");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

module.exports = {
	commandId: "4eea195f-6096-4be6-85c2-4662d2c9a871",
	name: "mastermind",
	description: "Guess the hidden color code in ten tries.",
	aliases: ["mm"],
	args: ArgsBuilder.create()
		.integer("length", { description: "Code length, 3-6" }),
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message, args) {
		const length = Math.max(3, Math.min(6, Number.parseInt(args[0], 10) || 4));
		const secret = createCode(length);
		const history = [];
		const maxAttempts = 10;
		const startedAt = Date.now();
		let attempts = 0;
		let over = false;
		let status = `Guess the ${length}-color code. Use initials or names, e.g. \`RGBY\` or \`red green blue yellow\`.`;

		function makeEmbed() {
			const colors = PEGS.map((color) => `${color.emoji} ${color.name} (\`${color.key}\`)`).join("  ");
			return embed(
				"Mastermind",
				[status, history.length ? code(history.join("\n"), "text") : ""].filter(Boolean).join("\n"),
				over ? COLORS.danger : COLORS.primary,
			).addFields(
				{ name: "Colors", value: colors },
				{ name: "Attempts", value: `${attempts} / ${maxAttempts}`, inline: true },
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
				over = true;
				status = `Game ended. The code was ${renderCode(secret)}.`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("ended");
				return;
			}
			if (over) return;

			const guess = parseGuess(input, length);
			if (!guess) {
				status = `Invalid guess. Enter exactly ${length} colors using ${PEGS.map((color) => color.key).join("")} or color names.`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				return;
			}

			attempts++;
			const result = feedback(secret, guess);
			history.push(`${attempts}. ${renderGuess(guess, result)}`);

			if (result.exact === length) {
				over = true;
				status = `Solved in **${attempts}** attempts and **${formatDuration(Date.now() - startedAt)}**!`;
				history.push(`Code: ${renderCode(secret)}`);
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("won");
				return;
			}

			if (attempts >= maxAttempts) {
				over = true;
				status = `Out of attempts. The code was ${renderCode(secret)}.`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				collector.stop("lost");
				return;
			}

			status = "Keep guessing.";
			await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				over = true;
				status = `Game timed out. The code was ${renderCode(secret)}.`;
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
			}
		});
	},
};
