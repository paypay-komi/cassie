const {
	ButtonStyle,
	ContainerBuilder,
	MessageFlags,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { COLORS, button, disableRows, row } = require("../../../lib/games/gameKit");
const {
	getMarriages,
	getSettings,
	removeMarriage,
} = require("../../../lib/marriages");
const { buildMessage } = require("../../../lib/v2Reply");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

const PAGE_SIZE = 25;

function statePayload(title, text, color, components = []) {
	const container = new ContainerBuilder()
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(`## ${title}\n${text}`),
		)
		.setAccentColor(color);
	return {
		components: [container, ...components],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
}

function confirmRow() {
	return row([
		button("divorce:confirm", "Confirm", ButtonStyle.Danger),
		button("divorce:cancel", "Cancel", ButtonStyle.Secondary),
	]);
}

function marriedDescription(since) {
	const timestamp = Date.parse(since);
	if (!Number.isFinite(timestamp)) return "Married";
	return `Married <t:${Math.floor(timestamp / 1000)}:R>`;
}

async function buildPicker(message, spouses, page, names) {
	const totalPages = Math.max(1, Math.ceil(spouses.length / PAGE_SIZE));
	const safePage = Math.min(Math.max(page, 0), totalPages - 1);
	const pageSpouses = spouses.slice(
		safePage * PAGE_SIZE,
		(safePage + 1) * PAGE_SIZE,
	);
	const labels = await Promise.all(
		pageSpouses.map(async (marriage) => {
			if (names.has(marriage.spouseId)) return names.get(marriage.spouseId);
			const user = await message.client.users
				.fetch(marriage.spouseId)
				.catch(() => null);
			const label = user?.username || marriage.spouseId;
			names.set(marriage.spouseId, label);
			return label;
		}),
	);

	const menu = new StringSelectMenuBuilder()
		.setCustomId("divorce:select")
		.setPlaceholder("Choose who to divorce")
		.addOptions(
			pageSpouses.map((marriage, index) =>
				new StringSelectMenuOptionBuilder()
					.setLabel(labels[index])
					.setDescription(marriedDescription(marriage.since))
					.setValue(marriage.spouseId),
			),
		);

	const components = [
		row([menu]),
		row([
			button("divorce:prev", "Previous", ButtonStyle.Secondary, {
				disabled: safePage === 0,
			}),
			button("divorce:next", "Next", ButtonStyle.Secondary, {
				disabled: safePage >= totalPages - 1,
			}),
			button("divorce:cancel", "Cancel", ButtonStyle.Secondary),
		]),
	];

	const description =
		totalPages > 1
			? `## Divorce\nChoose which marriage to end.\nPage ${safePage + 1}/${totalPages}`
			: "## Divorce\nChoose which marriage to end.";
	const container = new ContainerBuilder()
		.addTextDisplayComponents(new TextDisplayBuilder().setContent(description))
		.setAccentColor(COLORS.warning);

	return {
		container,
		components,
		page: safePage,
		totalPages,
	};
}

module.exports = {
	commandId: "1d79a1f9-77e1-4921-9438-bddd8f500287",
	name: "divorce",
	description: "End one of your marriages.",
	args: ArgsBuilder.create().user("user", {
		required: false,
		description: "The spouse to divorce",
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
		const settings = await getSettings(message.guildId);
		const scopeSuffix =
			settings.scope === "server" ? " in this server" : "";
		const spouses = await getMarriages(
			message.author.id,
			message.guildId,
		);
		if (spouses.length === 0) {
			return message.reply(
				buildMessage(
					`## Divorce\nYou are not married${scopeSuffix}.`,
					COLORS.warning,
				),
			);
		}

		const target = message.mentions.users.first();
		let selectedId = target?.id || null;
		if (selectedId && !spouses.some((marriage) => marriage.spouseId === selectedId)) {
			return message.reply(
				buildMessage(
					`## Divorce\nYou are not married to ${target}${scopeSuffix}.`,
					COLORS.warning,
				),
			);
		}
		if (!selectedId && spouses.length === 1) {
			selectedId = spouses[0].spouseId;
		}

		const names = new Map();
		let page = 0;
		let components;
		let payload;

		if (selectedId) {
			components = [confirmRow()];
			payload = statePayload(
				"Divorce",
				`Are you sure you want to divorce ${userMention(selectedId)}?`,
				COLORS.warning,
				components,
			);
		} else {
			const picker = await buildPicker(message, spouses, page, names);
			components = picker.components;
			page = picker.page;
			payload = {
				components: [picker.container, ...picker.components],
				flags: MessageFlags.IsComponentsV2,
				allowedMentions: { parse: [] },
			};
		}

		const prompt = await message.reply(payload);

		const collector = prompt.createMessageComponentCollector({
			time: 60000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("divorce:")) return;
			if (interaction.user.id !== message.author.id) {
				await interaction
					.reply({
						content: "This divorce request is not yours.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
				return;
			}

			if (interaction.customId === "divorce:select") {
				const chosen = interaction.values[0];
				const current = await getMarriages(
					message.author.id,
					message.guildId,
				);
				if (!current.some((marriage) => marriage.spouseId === chosen)) {
					await interaction
						.update(
							statePayload(
								"Divorce",
								"That marriage no longer exists.",
								COLORS.neutral,
								disableRows(components),
							),
						)
						.catch(() => {});
					collector.stop();
					return;
				}

				selectedId = chosen;
				components = [confirmRow()];
				await interaction
					.update(
						statePayload(
							"Divorce",
							`Are you sure you want to divorce ${userMention(selectedId)}?`,
							COLORS.warning,
							components,
						),
					)
					.catch(() => {});
				return;
			}

			await interaction.deferUpdate().catch(() => {});

			if (
				interaction.customId === "divorce:prev" ||
				interaction.customId === "divorce:next"
			) {
				const current = await getMarriages(
					message.author.id,
					message.guildId,
				);
				if (current.length === 0) {
					disableRows(components);
					await prompt
						.edit(
							statePayload(
								"Divorce",
								"You are not married.",
								COLORS.neutral,
								components,
							),
						)
						.catch(() => {});
					collector.stop();
					return;
				}

				page += interaction.customId === "divorce:next" ? 1 : -1;
				const picker = await buildPicker(message, current, page, names);
				components = picker.components;
				page = picker.page;
				await prompt
					.edit({
						components: [picker.container, ...picker.components],
						flags: MessageFlags.IsComponentsV2,
						allowedMentions: { parse: [] },
					})
					.catch(() => {});
				return;
			}

			disableRows(components);

			if (interaction.customId === "divorce:cancel") {
				await prompt
					.edit(
						statePayload(
							"Divorce",
							"Divorce cancelled.",
							COLORS.neutral,
							components,
						),
					)
					.catch(() => {});
				collector.stop();
				return;
			}

			if (!selectedId) {
				await interaction
					.followUp({
						content: "Choose a spouse first.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
				return;
			}

			const removed = await removeMarriage(
				message.author.id,
				selectedId,
				message.guildId,
			);
			await prompt
				.edit(
					statePayload(
						"Divorce",
						removed
							? `You are now divorced from ${userMention(selectedId)}.`
							: "That marriage no longer exists.",
						removed ? COLORS.danger : COLORS.neutral,
						components,
					),
				)
				.catch(() => {});
			collector.stop();
		});

		collector.on("end", async (_, reason) => {
			if (reason !== "time") return;
			disableRows(components);
			await prompt
				.edit(
					statePayload(
						"Divorce",
						"This divorce request expired.",
						COLORS.neutral,
						components,
					),
				)
				.catch(() => {});
		});
	},
};
