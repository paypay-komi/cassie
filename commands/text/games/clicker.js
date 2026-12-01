const {
	COLORS,
	button,
	denyIfNotUser,
	embed,
	row,
} = require("../../../lib/games/gameKit");
const { ButtonStyle } = require("discord.js");

module.exports = {
	commandId: "3b2e5a9d-c873-4ed0-a2ee-94786e176fce",
	name: "clicker",
	description: "Click the button, buy upgrades, and build an auto-clicker.",
	aliases: ["buttonpresser", "button"],
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		let score = 0;
		let totalClicks = 0;
		let perClick = 1;
		let autoClickers = 0;
		let upgrades = 0;
		let over = false;

		const upgradeCost = () => 25 * 2 ** upgrades;
		const autoCost = () => 100 * 2 ** autoClickers;

		function makeComponents() {
			return [
				row([
					button("clicker:click", "Click", ButtonStyle.Primary, { disabled: over }),
					button("clicker:upgrade", `Upgrade (${upgradeCost()})`, ButtonStyle.Success, {
						disabled: over || score < upgradeCost(),
					}),
					button("clicker:auto", `Auto (${autoCost()})`, ButtonStyle.Success, {
						disabled: over || score < autoCost(),
					}),
				]),
				row([button("clicker:end", "End", ButtonStyle.Danger, { disabled: over })]),
			];
		}

		function makeEmbed() {
			return embed("Clicker", "Click the button to earn points. Spend points on upgrades and auto-clickers.", over ? COLORS.danger : COLORS.primary)
				.addFields(
					{ name: "Points", value: score.toLocaleString(), inline: true },
					{ name: "Per Click", value: perClick.toLocaleString(), inline: true },
					{ name: "Auto / 5s", value: autoClickers.toLocaleString(), inline: true },
					{ name: "Clicks", value: totalClicks.toLocaleString(), inline: true },
					{ name: "Upgrades", value: upgrades.toLocaleString(), inline: true },
				);
		}

		async function update() {
			await gameMessage
				.edit({ embeds: [makeEmbed()], components: makeComponents() })
				.catch(() => {});
		}

		const gameMessage = await message.reply({
			embeds: [makeEmbed()],
			components: makeComponents(),
		});

		const collector = gameMessage.createMessageComponentCollector({
			time: 600000,
		});

		const interval = setInterval(() => {
			if (over || !autoClickers) return;
			score += autoClickers;
			update();
		}, 5000);

		function stop() {
			over = true;
			clearInterval(interval);
			collector.stop();
		}

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("clicker:")) return;
			if (await denyIfNotUser(interaction, message.author.id)) return;
			await interaction.deferUpdate().catch(() => {});
			if (over) return;

			switch (interaction.customId) {
				case "clicker:click":
					score += perClick;
					totalClicks++;
					break;
				case "clicker:upgrade":
					if (score < upgradeCost()) return;
					score -= upgradeCost();
					perClick++;
					upgrades++;
					break;
				case "clicker:auto":
					if (score < autoCost()) return;
					score -= autoCost();
					autoClickers++;
					break;
				case "clicker:end":
					stop();
					break;
				default:
					return;
			}

			await update();
		});

		collector.on("end", async (_, reason) => {
			if (reason === "time") {
				over = true;
				clearInterval(interval);
				await update();
			}
		});
	},
};
