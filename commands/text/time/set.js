const Discord = require("discord.js");
const db = require("../../../db");
const ct = require("countries-and-timezones");
const {
	formatUtcOffset,
	getUtcOffset,
	parseTimeOfDay,
} = require("../../../lib/parseTimeOfDay");

function usageMessage(title) {
	return [
		title,
		"Use your **current local time**, not your timezone name.",
		"",
		"**12-hour and 24-hour formats both work:**",
		"• `c.time set 9:30 PM`",
		"• `c.time set 9pm`",
		"• `c.time set 21:30`",
		"• `c.time set 2130`",
		"",
		"After that, I'll calculate your UTC offset and let you choose an exact timezone for daylight saving accuracy.",
	].join("\n");
}

module.exports = {
	commandId: "21567e33-4c20-4f84-b05a-e8a6c22a980e",
	name: "set",
	description: "Set your time zone using your current local time",
	requiredBotPermissions: [
		Discord.PermissionsBitField.Flags.SendMessages,
		Discord.PermissionsBitField.Flags.ReadMessageHistory,
	],
	parent: "time",

	async execute(message, args) {
		if (args.length === 0) {
			return message.reply(usageMessage("**Set your time zone**"));
		}

		const parsedTime = parseTimeOfDay(args.join(" "));
		if (!parsedTime) {
			return message.reply(
				usageMessage(
					"**I couldn't read that time.** Try one of these examples:",
				),
			);
		}

		const offsetMinutes = getUtcOffset(parsedTime.hour, parsedTime.minute);
		const offsetLabel = formatUtcOffset(offsetMinutes);

		const row = new Discord.ActionRowBuilder().addComponents(
			new Discord.ButtonBuilder()
				.setCustomId(`time-set_zone_${message.author.id}`)
				.setLabel("Choose timezone")
				.setStyle(Discord.ButtonStyle.Primary),
			new Discord.ButtonBuilder()
				.setCustomId(`time-set_offset_${message.author.id}`)
				.setLabel("Use fixed offset")
				.setStyle(Discord.ButtonStyle.Secondary),
		);

		const question = await message.reply({
			content: `Based on that, your UTC offset is **${offsetLabel}**.\n\nChoose your exact timezone so daylight saving is handled automatically, or keep the fixed offset.`,
			components: [row],
		});

		const collector = question.createMessageComponentCollector({
			time: 60000,
			componentType: Discord.ComponentType.Button,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.isButton()) return;

			const [, choice, creatorId] = interaction.customId.split("_");

			if (creatorId !== interaction.user.id) {
				return interaction.reply({
					content: "Only the person who ran this command can use these buttons.",
					flags: Discord.MessageFlags.Ephemeral,
				});
			}

			await interaction.deferUpdate();
			collector.stop(choice);
		});

		function saveFixedOffset() {
			return db.prisma.userTimezone.upsert({
				where: { userId: message.author.id },
				update: {
					minsOffset: offsetMinutes,
					timeZoneString: "NONE",
				},
				create: {
					userId: message.author.id,
					minsOffset: offsetMinutes,
					timeZoneString: "NONE",
				},
			});
		}

		function paginateMenu(options) {
			let currentPage = 0;
			const pages = [];

			for (let index = 0; index < options.length; index += 25) {
				pages.push(options.slice(index, index + 25));
			}

			const buttonRow = new Discord.ActionRowBuilder().addComponents(
				new Discord.ButtonBuilder()
					.setCustomId("timezone_prev")
					.setLabel("Previous")
					.setStyle(Discord.ButtonStyle.Secondary),
				new Discord.ButtonBuilder()
					.setCustomId("timezone_next")
					.setLabel("Next")
					.setStyle(Discord.ButtonStyle.Secondary),
			);

			function createMenuRow() {
				const selectMenu = new Discord.StringSelectMenuBuilder()
					.setCustomId("timezone_menu")
					.setPlaceholder("Select your timezone");

				for (const option of pages[currentPage]) {
					selectMenu.addOptions(
						new Discord.StringSelectMenuOptionBuilder()
							.setLabel(option.name)
							.setValue(option.name)
							.setDescription(formatUtcOffset(option.utcOffset)),
					);
				}

				return new Discord.ActionRowBuilder().addComponents(selectMenu);
			}

			function updateMessage() {
				const contentWithoutPage = question.content.replace(
					/\n\nPage \d+ of \d+$/,
					"",
				);
				const components = [createMenuRow()];
				if (pages.length > 1) components.push(buttonRow);

				return question.edit({
					components,
					content: `${contentWithoutPage}\n\nPage ${currentPage + 1} of ${pages.length}`,
				});
			}

			updateMessage();

			const optionCollector = question.createMessageComponentCollector({
				time: 120000,
			});

			optionCollector.on("collect", async (interaction) => {
				if (interaction.user.id !== message.author.id) {
					return interaction.reply({
						content: "Only the person who ran this command can use this menu.",
						flags: Discord.MessageFlags.Ephemeral,
					});
				}

				await interaction.deferUpdate();

				if (interaction.isButton()) {
					if (interaction.customId === "timezone_prev") {
						currentPage =
							(currentPage - 1 + pages.length) % pages.length;
					} else if (interaction.customId === "timezone_next") {
						currentPage = (currentPage + 1) % pages.length;
					}

					return updateMessage();
				}

				if (!interaction.isStringSelectMenu()) return;

				const timezone = interaction.values[0];

				await db.prisma.userTimezone.upsert({
					where: { userId: message.author.id },
					update: {
						timeZoneString: timezone,
						minsOffset: 0,
					},
					create: {
						userId: message.author.id,
						timeZoneString: timezone,
						minsOffset: 0,
					},
				});

				await question.edit({
					content: `Saved **${timezone}**. It will handle daylight saving automatically.`,
					components: [],
				});
				optionCollector.stop("selected");
			});

			optionCollector.on("end", (_, reason) => {
				if (reason === "selected") return;

				question.edit({
					content:
						"Timed out. Nothing was saved.\n\nRun `c.time set` again when you're ready.",
					components: [],
				});
			});
		}

		collector.on("end", async (_, reason) => {
			if (reason === "zone") {
				const zones = Object.values(ct.getAllTimezones()).filter(
					(timezone) =>
						timezone.utcOffset === offsetMinutes ||
						timezone.dstOffset === offsetMinutes,
				);

				if (zones.length === 0) {
					await saveFixedOffset();

					return question.edit({
						content: `I couldn't find a named timezone matching **${offsetLabel}**, so I saved that fixed offset. It won't adjust for daylight saving.\n\nIf that looks wrong, run \`c.time set 9:30 PM\` again.`,
						components: [],
					});
				}

				await question.edit({
					content:
						"Select your timezone below. Named timezones handle daylight saving automatically.\n\nIf yours isn't listed, pick the closest match to your location.",
					components: [],
				});

				return paginateMenu(zones);
			}

			if (reason === "offset") {
				await saveFixedOffset();

				return question.edit({
					content: `Saved **${offsetLabel}** as a fixed offset.\n\nThis won't adjust for daylight saving. Run \`c.time set 9:30 PM\` again if you want to choose a named timezone.`,
					components: [],
				});
			}

			question.edit({
				content:
					"Timed out. Nothing was saved.\n\nRun `c.time set` again when you're ready.",
				components: [],
			});
		});
	},
};
