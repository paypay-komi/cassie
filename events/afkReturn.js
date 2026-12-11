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

const SNOOZE_MS = 60_000;

module.exports = {
	name: Events.MessageCreate,
	async execute(client, message) {
		const user = message.author;

		if (message.system) return;
		if (!client.afk.has(user.id)) return;
		const afkData = client.afk.get(user.id);
		if (!afkData.SnoozeTime) afkData.SnoozeTime = Date.now();
		if (afkData.SnoozeTime > Date.now()) return;
		const afk_buttons = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId(`AFK_${user.id}_snooze`)
				.setLabel("Snooze 1m")
				.setStyle(ButtonStyle.Secondary),
			new ButtonBuilder()
				.setCustomId(`AFK_${user.id}_remove`)
				.setLabel("Remove AFK")
				.setStyle(ButtonStyle.Primary),
		);
		const prompt = {
			content:
				"You're back. Remove your AFK status, or snooze notifications for 1 minute? Mentions will still be logged.",
			components: [afk_buttons],
		};
		let interaction_message;
		try {
			interaction_message = await message.reply(prompt);
		} catch (err) {
			if (err?.code !== 50035) throw err;
			interaction_message = await message.channel.send(prompt);
		}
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
			if (action == "snooze") {
				afkData.SnoozeTime = Date.now() + SNOOZE_MS;
				afkData.SnoozeMentionsUntil = afkData.SnoozeTime;
				await interaction.reply({
					content:
						"Snoozed AFK notifications for 1 minute. Mentions are still being logged.",
					flags: MessageFlags.Ephemeral,
				});
				return collector.stop("snoozed");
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

			if (reason == "snoozed") return;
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
			const { content, components, allowedMentions } = createAfkSummary({
				user: message.author,
				afkData: afkDataSnapshot,
				mentions,
				since,
			});

			await message.channel
				.send({ content, components, allowedMentions })
				.catch(() => {});
		});
		afkData.SnoozeTime = Date.now() + SNOOZE_MS;
	},
};
