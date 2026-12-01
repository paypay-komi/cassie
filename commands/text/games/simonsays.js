const {
	COLORS,
	button,
	denyIfNotUser,
	disableRows,
	embed,
	pick,
	row,
} = require("../../../lib/games/gameKit");
const { ButtonStyle } = require("discord.js");

const CHOICES = [
	{ id: "red", label: "Red", emoji: "🔴", style: ButtonStyle.Danger },
	{ id: "green", label: "Green", emoji: "🟢", style: ButtonStyle.Success },
	{ id: "blue", label: "Blue", emoji: "🔵", style: ButtonStyle.Primary },
	{ id: "yellow", label: "Yellow", emoji: "🟡", style: ButtonStyle.Secondary },
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = {
	commandId: "4e54780a-99c4-4c35-b42b-4fff8190038e",
	name: "simonsays",
	description: "Watch the color sequence and repeat it from memory.",
	aliases: ["simon"],
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		let sequence = [];
		let inputIndex = 0;
		let round = 0;
		let score = 0;
		let best = 0;
		let over = false;
		let showing = false;
		let session = 0;

		function makeComponents(enabled = true) {
			return [
				row(CHOICES.map((choice) =>
					button(`simon:${choice.id}`, choice.label, choice.style, {
						emoji: choice.emoji,
						disabled: !enabled,
					}),
				)),
				row([
					button("simon:start", "Start", ButtonStyle.Success, { disabled: showing }),
					button("simon:end", "End", ButtonStyle.Danger, { disabled: !round }),
				]),
			];
		}

		function makeEmbed(status = "Press **Start** to begin.") {
			return embed("Simon Says", status, over ? COLORS.danger : COLORS.primary)
				.addFields(
					{ name: "Round", value: String(round || 0), inline: true },
					{ name: "Sequence", value: String(sequence.length), inline: true },
					{ name: "Best", value: String(best), inline: true },
				);
		}

		const gameMessage = await message.reply({
			embeds: [makeEmbed()],
			components: makeComponents(false),
		});

		const collector = gameMessage.createMessageComponentCollector({
			time: 300000,
		});

		async function playback(currentSession) {
			showing = true;
			await gameMessage
				.edit({ embeds: [makeEmbed("Watch closely...")], components: makeComponents(false) })
				.catch(() => {});

			for (const color of sequence) {
				if (currentSession !== session || over) return;
				const choice = CHOICES.find((entry) => entry.id === color);
				await gameMessage
					.edit({ embeds: [makeEmbed(`**${choice.emoji} ${choice.label}**`)], components: makeComponents(false) })
					.catch(() => {});
				await wait(650);
				if (currentSession !== session || over) return;
				await gameMessage
					.edit({ embeds: [makeEmbed("...")], components: makeComponents(false) })
					.catch(() => {});
				await wait(250);
			}

			if (currentSession !== session || over) return;
			showing = false;
			await gameMessage
				.edit({
					embeds: [makeEmbed("Your turn: repeat the sequence.")],
					components: makeComponents(true),
				})
				.catch(() => {});
		}

		async function startGame() {
			session++;
			sequence = [pick(CHOICES).id];
			inputIndex = 0;
			round = 1;
			score = 0;
			over = false;
			showing = false;
			await playback(session);
		}

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("simon:")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});

			const action = interaction.customId.split(":")[1];
			if (action === "start") {
				await startGame();
				return;
			}
			if (action === "end") {
				session++;
				over = true;
				showing = false;
				await gameMessage
					.edit({ embeds: [makeEmbed("Game ended.")], components: makeComponents(false) })
					.catch(() => {});
				return;
			}
			if (over || showing) return;

			if (action !== sequence[inputIndex]) {
				over = true;
				session++;
				const expected = sequence
					.map((color) => CHOICES.find((choice) => choice.id === color).emoji)
					.join(" ");
				await gameMessage
					.edit({
						embeds: [makeEmbed(`Wrong! The sequence was ${expected}.`)],
						components: makeComponents(false),
					})
					.catch(() => {});
				return;
			}

			inputIndex++;
			if (inputIndex < sequence.length) return;

			score++;
			best = Math.max(best, score);
			round++;
			inputIndex = 0;
			sequence.push(pick(CHOICES).id);
			await gameMessage
				.edit({ embeds: [makeEmbed("Correct! Next round...")], components: makeComponents(false) })
				.catch(() => {});
			await wait(800);
			await playback(session);
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				over = true;
				showing = false;
				session++;
				await gameMessage
					.edit({ embeds: [makeEmbed("Game timed out.")], components: disableRows(makeComponents(false)) })
					.catch(() => {});
			}
		});
	},
};
