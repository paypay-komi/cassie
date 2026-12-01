const {
	Events,
	MessageFlags,
	ActionRowBuilder,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { getLogger } = require("../lib/logger");
const tickets = require("../lib/tickets");
const { buildMessage } = require("../lib/v2Reply");

const log = getLogger("TicketEvents");
const MAX_MODAL_FIELDS = 5;

async function respond(interaction, text, color = 0xe05252) {
	if (interaction.deferred || interaction.replied) {
		return interaction.editReply(buildMessage(text, color)).catch(() => {});
	}
	return interaction
		.reply({
			...buildMessage(text, color),
			flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
		})
		.catch(() => {});
}

async function getForm(prisma, option) {
	if (!option?.formId) return null;
	return prisma.ticketForm.findUnique({
		where: { id: option.formId },
		include: { fields: { orderBy: { order: "asc" } } },
	});
}

async function createAndReply(client, interaction, panelId, optionId, formData = null) {
	await interaction.deferReply({ ephemeral: true });
	const result = await tickets.createTicket({
		client,
		guild: interaction.guild,
		creator: interaction.user,
		prisma: client.db.prisma,
		panelId,
		optionId,
		formData,
	});

	if (result.error) return respond(interaction, result.error);
	return respond(
		interaction,
		`Ticket #${result.ticketNumber} created in ${channelMention(result.channelId)}\nCategory: **${result.optionLabel}**`,
		0x57f287,
	);
}

async function openTicket(client, interaction, panelId, optionId) {
	const prisma = client.db.prisma;
	const panel = await tickets.getPanelById(prisma, interaction.guild.id, panelId);
	if (!panel) return respond(interaction, "Ticket panel not found. Run `tickets setup`.");

	const option = panel.options.find((item) => item.id === optionId);
	if (!option) return respond(interaction, "Ticket option not found. Ask staff to refresh the panel.");

	const form = await getForm(prisma, option);
	const fields = (form?.fields || []).slice(0, MAX_MODAL_FIELDS);
	if (!fields.length) {
		return createAndReply(client, interaction, panelId, optionId);
	}

	const modal = new ModalBuilder()
		.setCustomId(`ticket:form:${panel.id}:${option.id}`)
		.setTitle(String(form.title || "Support Request").slice(0, 45));

	modal.addComponents(
		fields.map((field) =>
			new ActionRowBuilder().addComponents(
				new TextInputBuilder()
					.setCustomId(field.key)
					.setLabel(String(field.label).slice(0, 45))
					.setStyle(
						field.type === "long_text"
							? TextInputStyle.Paragraph
							: TextInputStyle.Short,
					)
					.setRequired(field.required !== false)
					.setMaxLength(1000),
			),
		),
	);

	return interaction.showModal(modal).catch((err) => {
		log.error("Failed to show ticket form: " + err.message);
	});
}

async function handleClaim(client, interaction, ticketId) {
	const prisma = client.db.prisma;
	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: interaction.guild.id },
		include: { option: true },
	});
	if (!ticket) return respond(interaction, "Ticket not found.");
	if (!tickets.isSupportMember(interaction.member, ticket.option)) {
		return respond(interaction, "Only support staff can claim tickets.");
	}

	await interaction.deferReply({ ephemeral: true });
	const result = await tickets.claimTicket({
		client,
		guild: interaction.guild,
		prisma,
		ticketId,
		claimer: interaction.user,
	});
	if (result.error) return respond(interaction, result.error);
	return respond(interaction, "Ticket claimed.", 0x57f287);
}

async function handleUnclaim(client, interaction, ticketId) {
	const prisma = client.db.prisma;
	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: interaction.guild.id },
		include: { option: true },
	});
	if (!ticket) return respond(interaction, "Ticket not found.");
	if (
		ticket.claimedById !== interaction.user.id &&
		!tickets.isSupportMember(interaction.member, ticket.option)
	) {
		return respond(interaction, "Only support staff or the assigned member can release this ticket.");
	}

	await interaction.deferReply({ ephemeral: true });
	const result = await tickets.unclaimTicket({
		client,
		guild: interaction.guild,
		prisma,
		ticketId,
		actor: interaction.member,
	});
	if (result.error) return respond(interaction, result.error);
	return respond(interaction, "Ticket released.", 0x57f287);
}

async function handleClose(client, interaction, ticketId) {
	const prisma = client.db.prisma;
	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: interaction.guild.id },
		include: { option: true },
	});
	if (!ticket) return respond(interaction, "Ticket not found.");
	if (
		!tickets.canManageTicket({
			member: interaction.member,
			ticket,
			option: ticket.option,
		})
	) {
		return respond(interaction, "You cannot close this ticket.");
	}

	await interaction.deferReply({ ephemeral: true });
	const result = await tickets.closeTicket({
		client,
		guild: interaction.guild,
		prisma,
		ticketId,
		closedBy: interaction.user.id,
		reason: "Closed from ticket header",
	});
	if (result.error) return respond(interaction, result.error);
	return respond(interaction, "Ticket closed.", 0xe05252);
}

async function handleInteraction(client, interaction) {
	if (!interaction.guild) return;

	const prisma = client.db.prisma;
	const guild = interaction.guild;
	const customId = interaction.customId || "";

	if (interaction.isButton() && customId.startsWith("ticket:open:")) {
		const [, , panelId, optionId] = customId.split(":");
		return openTicket(client, interaction, panelId, optionId);
	}

	if (interaction.isStringSelectMenu() && customId.startsWith("ticket:select:")) {
		const panelId = customId.split(":")[2];
		const optionId = interaction.values[0];
		return openTicket(client, interaction, panelId, optionId);
	}

	if (interaction.isModalSubmit() && customId.startsWith("ticket:form:")) {
		const [, , panelId, optionId] = customId.split(":");
		const panel = await tickets.getPanelById(prisma, guild.id, panelId);
		const option = panel?.options.find((item) => item.id === optionId);
		if (!panel || !option) {
			return respond(interaction, "This ticket form is no longer available.");
		}

		const form = await getForm(prisma, option);
		const formData = (form?.fields || []).slice(0, MAX_MODAL_FIELDS).map((field) => {
			let value = "";
			try {
				value = interaction.fields.getTextInputValue(field.key);
			} catch {
				value = "";
			}
			return { key: field.key, label: field.label, value };
		});
		return createAndReply(client, interaction, panelId, optionId, formData);
	}

	if (interaction.isButton() && customId.startsWith("ticket:claim:")) {
		return handleClaim(client, interaction, customId.split(":")[2]);
	}

	if (interaction.isButton() && customId.startsWith("ticket:unclaim:")) {
		return handleUnclaim(client, interaction, customId.split(":")[2]);
	}

	if (interaction.isButton() && customId.startsWith("ticket:close:")) {
		return handleClose(client, interaction, customId.split(":")[2]);
	}
}

module.exports = {
	name: Events.InteractionCreate,
	description: "Handles ticket panels, forms, and in-ticket buttons",

	async execute(client, interaction) {
		try {
			await handleInteraction(client, interaction);
		} catch (err) {
			log.error(`Ticket interaction failed: ${err.message}`);
			if (interaction.isRepliable?.()) {
				await respond(interaction, "Something went wrong while handling that ticket action.");
			}
		}
	},
};
