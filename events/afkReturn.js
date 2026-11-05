const {
	ComponentType,
	Events,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} = require("discord.js");
const db = require("../db");
const { createAfkSummary } = require("../lib/afkSummary");

module.exports = {
	name: Events.MessageCreate,
	async execute(client, message) {
		const user = message.author;

		if (!client.afk.has(user.id)) return;
		const afkData = client.afk.get(user.id);
		if (!afkData.SnoozeTime) afkData.SnoozeTime = Date.now();
		if (afkData.SnoozeTime > Date.now()) return;
		const afk_buttons = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId(`AFK_${user.id}_keep`)
				.setLabel("❎")
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder()
				.setCustomId(`AFK_${user.id}_remove`)
				.setLabel("✅")
				.setStyle(ButtonStyle.Primary),
		);
		const interaction_message = await message.reply({
			content: "do you want to remove your afk",
			components: [afk_buttons],
		});
		const collector = interaction_message.createMessageComponentCollector({
			componentType: ComponentType.Button,
			time: 60_000,
		});
		collector.on("collect", async (interaction) => {
			const [, collectedId, action] = interaction.customId.split("_");
			if (interaction.user.id != collectedId)
				return await interaction.reply({
					content: "this is not your button",
					flags: MessageFlags.Ephemeral,
				});
			if (action == "keep") {
				await interaction.reply({
					content: "got it snoozing this message for 1 minute",
					flags: MessageFlags.Ephemeral,
				});
				return collector.stop("kept");
			}
			if (action == "remove") {
				await interaction.reply({
					content: "removing afk",
					flags: MessageFlags.Ephemeral,
				});
				return collector.stop("removed");
			}
		});
		collector.on("end", async (collected, reason) => {
			await interaction_message.delete().catch(() => {});

			if (reason == "kept") return;
			if (reason == "time") return;

			const afkDataSnapshot = client.afk.get(message.author.id);
			const mentions = await db.prisma.globalAfkMention
				.findMany({
					where: { userId: message.author.id },
					orderBy: { createdAt: "desc" },
					take: 20,
				})
				.catch(() => []);
			await db.prisma.globalAfkUser
				.delete({ where: { userId: message.author.id } })
				.catch(() => {});
			client.afk.delete(message.author.id);

			const since = afkDataSnapshot?.since
				? new Date(afkDataSnapshot.since)
				: new Date();
			const { content, components } = createAfkSummary({
				user: message.author,
				afkData: afkDataSnapshot,
				mentions,
				since,
			});

			await message.channel
				.send({ content, components })
				.catch(() => {});
		});
		afkData.SnoozeTime = Date.now() + 60_000;
	},
};
