const {
	ButtonStyle,
	ContainerBuilder,
	MessageFlags,
	TextDisplayBuilder,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { COLORS, button, disableRows, row } = require("../../../lib/games/gameKit");
const { getMarriages, getSettings } = require("../../../lib/marriages");
const { buildMessage } = require("../../../lib/v2Reply");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

const PAGE_SIZE = 10;

function buildPage(spouses, target, page) {
	const totalPages = Math.max(1, Math.ceil(spouses.length / PAGE_SIZE));
	const safePage = Math.min(Math.max(page, 0), totalPages - 1);
	const slice = spouses.slice(
		safePage * PAGE_SIZE,
		(safePage + 1) * PAGE_SIZE,
	);

	const lines = slice.map((marriage, index) => {
		const timestamp = Date.parse(marriage.since);
		const since = Number.isFinite(timestamp)
			? `<t:${Math.floor(timestamp / 1000)}:R>`
			: "unknown";
		return `${safePage * PAGE_SIZE + index + 1}. ${userMention(marriage.spouseId)} - ${since}`;
	});

	const count = spouses.length;
	const content = [
		"## Spouses",
		`${target} has **${count}** spouse${count === 1 ? "" : "s"}.`,
		totalPages > 1 ? `Page ${safePage + 1}/${totalPages}` : null,
		"",
		...lines,
	]
		.filter((line) => line !== null)
		.join("\n");

	const container = new ContainerBuilder()
		.addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
		.setAccentColor(COLORS.primary);

	const components =
		totalPages > 1
			? [
					row([
						button("spouses:prev", "Previous", ButtonStyle.Secondary, {
							disabled: safePage === 0,
						}),
						button("spouses:next", "Next", ButtonStyle.Secondary, {
							disabled: safePage >= totalPages - 1,
						}),
					]),
				]
			: [];

	return {
		container,
		components,
		page: safePage,
		totalPages,
	};
}

module.exports = {
	commandId: "3392cd7e-44e2-450c-8d53-8201d879b2ef",
	name: "spouses",
	aliases: ["wives", "marriages"],
	description: "List your spouses.",
	args: ArgsBuilder.create().user("user", {
		required: false,
		description: "The user whose spouses to list",
	}),
	category: {
		name: "Social",
		description: "Community features and interactions.",
		order: 60,
	},
	guildUse: true,
	dmUse: false,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		const target = message.mentions.users.first() || message.author;
		const settings = await getSettings(message.guildId);
		const scopeSuffix =
			settings.scope === "server" ? " in this server" : "";
		const spouses = await getMarriages(target.id, message.guildId);
		if (spouses.length === 0) {
			return message.reply(
				buildMessage(
					`## Spouses\n${
						target.id === message.author.id
							? `You are not married${scopeSuffix}.`
							: `${target} is not married${scopeSuffix}.`
					}`,
					COLORS.warning,
				),
			);
		}

		let page = 0;
		let view = buildPage(spouses, target, page);
		page = view.page;

		const prompt = await message.reply({
			components: [view.container, ...view.components],
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: [] },
		});

		if (view.totalPages <= 1) return;

		const collector = prompt.createMessageComponentCollector({
			time: 120000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("spouses:")) return;
			if (interaction.user.id !== message.author.id) {
				await interaction
					.reply({
						content: "Only the person who ran this command can change pages.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
				return;
			}

			page += interaction.customId === "spouses:next" ? 1 : -1;
			view = buildPage(spouses, target, page);
			page = view.page;
			await interaction
				.update({
					components: [view.container, ...view.components],
					flags: MessageFlags.IsComponentsV2,
					allowedMentions: { parse: [] },
				})
				.catch(() => {});
		});

		collector.on("end", async (_, reason) => {
			if (reason !== "time") return;
			disableRows(view.components);
			await prompt
				.edit({
					components: [view.container, ...view.components],
					flags: MessageFlags.IsComponentsV2,
					allowedMentions: { parse: [] },
				})
				.catch(() => {});
		});
	},
};
