// AI-assisted: lets the invoker edit or delete their own c.say webhook message.
const {
	Events,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	ActionRowBuilder,
} = require("discord.js");
const {
	getImpersonationWebhook,
	recreateImpersonationWebhook,
} = require("../lib/impersonationWebhook");
const { sayControlsRow } = require("../lib/sayControls");
const { getLogger } = require("../lib/logger");

const log = getLogger("SayControls");
const WEBHOOK_ERROR_CODES = new Set([10015, 50027]);

async function removeMessage(interaction, webhook, messageId) {
	if (webhook) {
		try {
			await webhook.deleteMessage(messageId);
			return true;
		} catch {}
	}
	try {
		const target = await interaction.channel.messages.fetch(messageId);
		await target.delete();
		return true;
	} catch {
		return false;
	}
}

function editModal(invokerId, messageId, current) {
	const modal = new ModalBuilder()
		.setCustomId(`say:modal:${invokerId}:${messageId}`)
		.setTitle("Edit your say message");
	modal.addComponents(
		new ActionRowBuilder().addComponents(
			new TextInputBuilder()
				.setCustomId("content")
				.setLabel("Message")
				.setStyle(TextInputStyle.Paragraph)
				.setMaxLength(2000)
				.setRequired(true)
				.setValue(current || " "),
		),
	);
	return modal;
}

module.exports = {
	name: Events.InteractionCreate,
	description: "Edit/delete buttons for c.say messages",

	async execute(client, interaction) {
		if (!interaction.isButton() && !interaction.isModalSubmit()) return;
		const customId = interaction.customId || "";
		if (!customId.startsWith("say:")) return;

		const parts = customId.split(":");
		const action = parts[1];
		const invokerId = parts[2];
		if (!invokerId) return;

		if (interaction.user.id !== invokerId) {
			return interaction
				.reply({
					content: "Only the person who sent this message can change it.",
					flags: MessageFlags.Ephemeral,
				})
				.catch(() => {});
		}

		if (interaction.isButton() && (action === "edit" || action === "delete")) {
			const messageId = interaction.message?.id;
			if (!messageId) return;

			if (action === "delete") {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
				const webhook = await getImpersonationWebhook(
					client.db.prisma,
					interaction.channel,
				).catch(() => null);
				const removed = await removeMessage(interaction, webhook, messageId);
				return interaction
					.editReply({
						content: removed
							? "Deleted your message."
							: "I couldn't delete that message.",
					})
					.catch(() => {});
			}

			const current = (interaction.message.content || "").slice(0, 2000);
			return interaction.showModal(editModal(invokerId, messageId, current)).catch((err) => {
				log.warn(`failed to show edit modal: ${err?.message || err}`);
			});
		}

		if (interaction.isModalSubmit() && action === "modal") {
			const messageId = parts[3];
			if (!messageId) return;

			const content = interaction.fields
				.getTextInputValue("content")
				.trim()
				.slice(0, 2000);
			if (!content) {
				return interaction
					.reply({
						content: "Message cannot be empty.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
			}

			await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
			const prisma = client.db.prisma;
			const components = [sayControlsRow(invokerId)];

			let webhook = await getImpersonationWebhook(prisma, interaction.channel).catch(
				() => null,
			);

			let editError = null;
			if (webhook) {
				try {
					await webhook.editMessage(messageId, {
						content,
						components,
						allowedMentions: { parse: ["users"] },
					});
					return interaction
						.editReply({ content: "Updated your message." })
						.catch(() => {});
				} catch (err) {
					editError = err;
					if (!WEBHOOK_ERROR_CODES.has(err?.code)) {
						log.warn(`say edit failed: ${err?.message || err}`);
					}
				}
			}

			// The original webhook may have been replaced; fall back to replacing
			// the message with a fresh post from the current webhook.
			if (WEBHOOK_ERROR_CODES.has(editError?.code)) {
				webhook = await recreateImpersonationWebhook(
					prisma,
					interaction.channel,
				).catch(() => webhook);
			}

			const removed = await removeMessage(interaction, webhook, messageId);
			if (!removed || !webhook) {
				return interaction
					.editReply({ content: "I couldn't edit that message anymore." })
					.catch(() => {});
			}

			try {
				const name = (
					interaction.member?.displayName || interaction.user.username
				).slice(0, 80);
				const avatarURL = interaction.user.displayAvatarURL({ size: 256 });
				await webhook.send({
					content,
					username: name,
					avatarURL,
					components,
					allowedMentions: { parse: ["users"] },
				});
				return interaction
					.editReply({ content: "Updated your message." })
					.catch(() => {});
			} catch (err) {
				log.warn(`say edit fallback failed: ${err?.message || err}`);
				return interaction
					.editReply({ content: "I couldn't edit that message anymore." })
					.catch(() => {});
			}
		}
	},
};
