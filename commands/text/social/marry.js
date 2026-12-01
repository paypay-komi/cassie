const {
	ButtonStyle,
	ContainerBuilder,
	MessageFlags,
	TextDisplayBuilder,
} = require("discord.js");
const { COLORS, button, disableRows, row } = require("../../../lib/games/gameKit");
const {
	addMarriage,
	getMarriages,
	getSettings,
} = require("../../../lib/marriages");
const { buildMessage } = require("../../../lib/v2Reply");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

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

module.exports = {
	commandId: "971a18ce-1af9-47a2-b577-9c7db334b15f",
	name: "marry",
	description: "Propose to another user.",
	args: ArgsBuilder.create()
		.user("user", { required: true, description: "The user to propose to" }),
	category: {
		name: "Social",
		description: "Community features and interactions.",
		order: 60,
	},
	guildUse: true,
	dmUse: false,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		const target = message.mentions.users.first();
		if (!target) {
			return message.reply(
				buildMessage("## Marriage\nMention the person you want to marry.", COLORS.warning),
			);
		}
		if (target.id === message.author.id) {
			return message.reply(
				buildMessage("## Marriage\nYou cannot marry yourself.", COLORS.danger),
			);
		}
		if (target.bot) {
			return message.reply(
				buildMessage("## Marriage\nYou cannot marry a bot.", COLORS.danger),
			);
		}

		const settings = await getSettings(message.guildId);
		if (settings.scope === "server") {
			const targetMember =
				message.guild.members.cache.get(target.id) ||
				(await message.guild.members.fetch(target.id).catch(() => null));
			if (!targetMember) {
				return message.reply(
					buildMessage(
						"## Marriage\nYou can only propose to members of this server while it uses server-only marriages.",
						COLORS.danger,
					),
				);
			}
		}

		const authorSpouses = await getMarriages(
			message.author.id,
			message.guildId,
		);
		if (authorSpouses.some((marriage) => marriage.spouseId === target.id)) {
			return message.reply(
				buildMessage(
					`## Marriage\nYou are already married to ${target}.`,
					COLORS.warning,
				),
			);
		}

		const targetSpouses = await getMarriages(target.id, message.guildId);
		if (targetSpouses.some((marriage) => marriage.spouseId === message.author.id)) {
			return message.reply(
				buildMessage(
					`## Marriage\nYou are already married to ${target}.`,
					COLORS.warning,
				),
			);
		}

		if (settings.scope === "server") {
			if (authorSpouses.length >= settings.limit) {
				return message.reply(
					buildMessage(
						`## Marriage\nYou already have the maximum of **${settings.limit}** spouse${settings.limit === 1 ? "" : "s"} in this server.`,
						COLORS.warning,
					),
				);
			}
			if (targetSpouses.length >= settings.limit) {
				return message.reply(
					buildMessage(
						`## Marriage\n${target} already has the maximum of **${settings.limit}** spouse${settings.limit === 1 ? "" : "s"} in this server.`,
						COLORS.warning,
					),
				);
			}
		}

		const components = [
			row([
				button("marry:accept", "Accept", ButtonStyle.Success),
				button("marry:decline", "Decline", ButtonStyle.Danger),
			]),
		];

		const proposal = await message.reply(
			statePayload(
				"Marriage Proposal",
				`${message.author} is proposing to ${target}.\n\n${target}, do you accept?`,
				COLORS.primary,
				components,
			),
		);

		const collector = proposal.createMessageComponentCollector({
			time: 120000,
		});

		collector.on("collect", async (interaction) => {
			if (!interaction.customId.startsWith("marry:")) return;
			if (interaction.user.id !== target.id) {
				await interaction
					.reply({
						content: "This proposal is not for you.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
				return;
			}

			await interaction.deferUpdate().catch(() => {});
			disableRows(components);

			if (interaction.customId === "marry:decline") {
				await proposal
					.edit(
						statePayload(
							"Marriage Proposal",
							`${target} declined ${message.author}'s proposal.`,
							COLORS.danger,
							components,
						),
					)
					.catch(() => {});
				collector.stop();
				return;
			}

			const result = await addMarriage(
				message.author.id,
				target.id,
				message.guildId,
			);
			if (!result.ok) {
				let reason = "That marriage could not be created.";
				if (result.alreadyMarried) reason = "You are already married.";
				if (result.limitReached) {
					reason =
						result.limitedUserId === target.id
							? `${target} already has the maximum of **${result.limit}** spouse${result.limit === 1 ? "" : "s"} in this server.`
							: `You already have the maximum of **${result.limit}** spouse${result.limit === 1 ? "" : "s"} in this server.`;
				}
				await proposal
					.edit(
						statePayload(
							"Marriage Proposal",
							reason,
							COLORS.danger,
							components,
						),
					)
					.catch(() => {});
				collector.stop();
				return;
			}

			await proposal
				.edit(
					statePayload(
						"Married",
						`${message.author} and ${target} are now married.`,
						COLORS.success,
						components,
					),
				)
				.catch(() => {});
			collector.stop();
		});

		collector.on("end", async (_, reason) => {
			if (reason !== "time") return;
			disableRows(components);
			await proposal
				.edit(
					statePayload(
						"Marriage Proposal",
						`${target} did not respond in time.`,
						COLORS.neutral,
						components,
					),
				)
				.catch(() => {});
		});
	},
};
