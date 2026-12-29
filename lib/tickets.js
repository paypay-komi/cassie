const {
	PermissionFlagsBits,
	ChannelType,
	MessageFlags,
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonStyle,
	StringSelectMenuBuilder,
	ContainerBuilder,
	TextDisplayBuilder,
	time,
	TimestampStyles,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { Buffer } = require("node:buffer");
const { getLogger } = require("./logger");
const { buildMessage } = require("./v2Reply");
const { renderGuildThemeMessage } = require("./themes");

const log = getLogger("Tickets");

const DEFAULT_CATEGORY_NAME = "Tickets";
const DEFAULT_PANEL_NAME = "Support";
const DEFAULT_PANEL_CHANNEL_NAME = "open-a-ticket";
const DEFAULT_OPTION_NAME = "general";
const DEFAULT_OPTION_LABEL = "General Support";
const DEFAULT_SUPPORT_ROLE_NAME = "Support Team";
const PANEL_TOPIC = "Ticket support panel";
const ACTIVE_STATUSES = ["open", "claimed"];
const MAX_TRANSCRIPT_MESSAGES = 2000;
const MAX_TRANSCRIPT_BYTES = 1_500_000;
const MAX_CLOSE_REASON = 500;
const MAX_OPEN_LIMIT = 100;
const MAX_FORM_QUESTIONS = 5;
const MAX_FORM_QUESTION_LENGTH = 45;
const creatingTickets = new Set();

function buttonStyle(style) {
	switch (Number(style)) {
		case ButtonStyle.Secondary:
			return ButtonStyle.Secondary;
		case ButtonStyle.Success:
			return ButtonStyle.Success;
		case ButtonStyle.Danger:
			return ButtonStyle.Danger;
		default:
			return ButtonStyle.Primary;
	}
}

function buildPanel(panel, options = [], strings = {}) {
	const title =
		strings.title || `## ${panel.name || DEFAULT_PANEL_NAME} Tickets`;
	const description =
		strings.description ||
		"Open a private ticket below and a member of our support team will assist you.";
	const container = new ContainerBuilder()
		.setAccentColor(0x5865f2)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`${title}\n${description}`,
			),
		);

	if (!options.length) {
		return container;
	}

	if (options.length === 1) {
		const option = options[0];
		const button = new ButtonBuilder()
			.setCustomId(`ticket:open:${panel.id}:${option.id}`)
			.setLabel(option.label || DEFAULT_OPTION_LABEL)
			.setStyle(buttonStyle(option.style));
		if (option.emoji) button.setEmoji(option.emoji);
		container.addActionRowComponents(new ActionRowBuilder().addComponents(button));
		return container;
	}

	const menu = new StringSelectMenuBuilder()
		.setCustomId(`ticket:select:${panel.id}`)
		.setPlaceholder(strings.placeholder || "Choose a ticket category...")
		.setMinValues(1)
		.setMaxValues(1)
		.addOptions(
			options.slice(0, 25).map((option) => {
				const item = {
					label: String(option.label || option.name || DEFAULT_OPTION_LABEL).slice(0, 100),
					value: option.id,
				};
				if (option.emoji) item.emoji = option.emoji;
				return item;
			}),
		);

	container.addActionRowComponents(
		new ActionRowBuilder().addComponents(menu),
	);
	return container;
}

function panelPayload(panel, options = [], strings = {}) {
	return {
		components: [buildPanel(panel, options, strings)],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
}

function timestamp(value, style = TimestampStyles.RelativeTime) {
	try {
		return time(value, style);
	} catch {
		return "unknown";
	}
}

function hasStaffPermissions(member) {
	if (!member?.permissions) return false;
	return (
		member.permissions.has(PermissionFlagsBits.Administrator) ||
		member.permissions.has(PermissionFlagsBits.ManageChannels) ||
		member.permissions.has(PermissionFlagsBits.ManageMessages)
	);
}

function memberHasSupportRole(member, supportRoleIds) {
	if (!member?.roles?.cache || !supportRoleIds?.length) return false;
	return supportRoleIds.some((roleId) => member.roles.cache.has(roleId));
}

function isSupportMember(member, option) {
	if (!member) return false;
	if (hasStaffPermissions(member)) return true;
	return memberHasSupportRole(member, option?.supportRoles || []);
}

function canManageTicket({ member, ticket, option }) {
	if (!member || !ticket) return false;
	if (ticket.ownerId === member.id) return true;
	return isSupportMember(member, option);
}

async function getGuildSupportRoleIds(prisma, guildId) {
	const options = await prisma.ticketOption.findMany({
		where: { panel: { guildId } },
		select: { supportRoles: true },
	});
	return [...new Set(options.flatMap((option) => option.supportRoles || []))];
}

async function isGuildSupportMember({ prisma, guildId, member }) {
	if (!member) return false;
	if (hasStaffPermissions(member)) return true;
	const roleIds = await getGuildSupportRoleIds(prisma, guildId).catch(() => []);
	return memberHasSupportRole(member, roleIds);
}

async function resolveGuildChannel(guild, channelId) {
	if (!channelId) return null;
	const cached = guild.channels.cache.get(channelId);
	if (cached) return cached;
	return guild.channels.fetch(channelId).catch(() => null);
}

async function resolveTicketChannel(guild, ticket) {
	return resolveGuildChannel(guild, ticket?.channelId);
}

function ticketStatusLabel(ticket) {
	switch (ticket.status) {
		case "claimed":
			return "Claimed";
		case "closed":
			return "Closed";
		case "deleted":
			return "Deleted";
		default:
			return "Open";
	}
}

function buildTicketHeaderPayload(ticket, strings = {}) {
	const option = ticket.option;
	const closed = ticket.status === "closed" || ticket.status === "deleted";
	const claimed = Boolean(ticket.claimedById);
	const accent = closed ? 0x95a5a6 : claimed ? 0xfee75c : 0x5865f2;
	const lines = [
		`## ${option?.label || ticket.subject || "Support Ticket"}`,
		strings.status ?? `**Status:** ${ticketStatusLabel(ticket)}`,
		strings.openedBy ??
			`**Opened by:** ${userMention(ticket.ownerId)} — ${timestamp(ticket.createdAt)}`,
	];

	if (ticket.claimedById) {
		lines.push(
			strings.claimedBy ??
				`**Claimed by:** ${userMention(ticket.claimedById)}`,
		);
	}
	if (ticket.status === "closed") {
		const closedLine =
			strings.closedBy ??
			(ticket.closedById
				? `**Closed by:** ${userMention(ticket.closedById)}`
				: (strings.closed ?? "**Closed**"));
		lines.push(
			`${closedLine}${ticket.closeReason ? ` — ${String(ticket.closeReason).slice(0, MAX_CLOSE_REASON)}` : ""}`,
		);
	}

	const answerLines = Array.isArray(ticket.formData)
		? ticket.formData
				.filter((field) => field?.value)
				.map((field) =>
					strings.formAnswer
						? strings.formAnswer
								.replace("{label}", field.label)
								.replace("{value}", field.value)
						: `**${field.label}:** ${field.value}`,
				)
		: [];
	if (answerLines.length) {
		lines.push(`\n**Request details**\n${answerLines.join("\n").slice(0, 1600)}`);
	}

	const claimButton = new ButtonBuilder()
		.setCustomId(`ticket:claim:${ticket.id}`)
		.setLabel(claimed ? "Claimed" : "Claim")
		.setStyle(ButtonStyle.Secondary)
		.setDisabled(closed || claimed);
	const releaseButton = new ButtonBuilder()
		.setCustomId(`ticket:unclaim:${ticket.id}`)
		.setLabel("Release")
		.setStyle(ButtonStyle.Secondary)
		.setDisabled(closed || !claimed);
	const closeButton = new ButtonBuilder()
		.setCustomId(`ticket:close:${ticket.id}`)
		.setLabel(closed ? "Closed" : "Close")
		.setStyle(ButtonStyle.Danger)
		.setDisabled(closed);

	const container = new ContainerBuilder()
		.setAccentColor(accent)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(lines.join("\n").slice(0, 3900)),
		)
		.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				claimButton,
				releaseButton,
				closeButton,
			),
		);

	return {
		components: [container],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
}

async function ticketHeaderStrings(prisma, ticket) {
	const guildId = ticket.guildId || ticket.panel?.guildId;
	if (!prisma || !guildId) return {};
	const theme = (key, vars) =>
		renderGuildThemeMessage(prisma, guildId, key, vars);
	return {
		status: await theme("ticketHeaderStatus", {
			status: ticketStatusLabel(ticket),
		}),
		openedBy: await theme("ticketHeaderOpenedBy", {
			owner: ticket.ownerId,
			time: timestamp(ticket.createdAt),
		}),
		claimedBy: ticket.claimedById
			? await theme("ticketHeaderClaimedBy", {
					claimer: ticket.claimedById,
				})
			: undefined,
		closedBy: ticket.closedById
			? await theme("ticketHeaderClosedBy", {
					closer: ticket.closedById,
				})
			: undefined,
		closed: await theme("ticketHeaderClosed"),
		formAnswer: await theme("ticketHeaderFormAnswer"),
	};
}

async function sendTicketHeader({ channel, ticket, prisma }) {
	const strings = await ticketHeaderStrings(prisma, ticket);
	const message = await channel
		.send(buildTicketHeaderPayload(ticket, strings))
		.catch((err) => {
			log.error(`Failed to send ticket header: ${err.message}`);
			return null;
		});
	if (message) await message.pin().catch(() => {});
	return message;
}

function componentHasCustomId(component, ids, seen = new Set()) {
	if (!component || typeof component !== "object" || seen.has(component)) {
		return false;
	}
	seen.add(component);
	if (component.customId && ids.includes(component.customId)) return true;
	if (component.custom_id && ids.includes(component.custom_id)) return true;
	if (component.data?.custom_id && ids.includes(component.data.custom_id)) return true;
	if (Array.isArray(component.components)) {
		return component.components.some((child) =>
			componentHasCustomId(child, ids, seen),
		);
	}
	return false;
}

function isTicketHeaderMessage(message, client, ticketId) {
	if (message?.author?.id !== client.user?.id) return false;
	const ids = [
		`ticket:claim:${ticketId}`,
		`ticket:unclaim:${ticketId}`,
		`ticket:close:${ticketId}`,
	];
	return (message.components || []).some((component) =>
		componentHasCustomId(component, ids),
	);
}

function findInCollection(collection, client, ticketId) {
	if (!collection) return null;
	for (const message of collection.values()) {
		if (isTicketHeaderMessage(message, client, ticketId)) return message;
	}
	return null;
}

function findInPins(items, client, ticketId) {
	for (const pin of items || []) {
		if (isTicketHeaderMessage(pin.message, client, ticketId)) return pin.message;
	}
	return null;
}

async function findTicketHeader({ client, channel, ticketId }) {
	const pinned = await channel.messages.fetchPins().catch(() => null);
	const pinnedHeader = findInPins(pinned?.items, client, ticketId);
	if (pinnedHeader) return pinnedHeader;

	const recent = await channel.messages.fetch({ limit: 100 }).catch(() => null);
	return findInCollection(recent, client, ticketId);
}

async function updateTicketHeader({ client, guild, prisma, ticketId }) {
	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: guild.id },
		include: { option: true, panel: true },
	});
	if (!ticket) return { error: "Ticket not found." };

	const channel = await resolveTicketChannel(guild, ticket);
	if (!channel) return { error: "Ticket channel not found." };

	const strings = await ticketHeaderStrings(prisma, ticket);
	let message = await findTicketHeader({ client, channel, ticketId: ticket.id });
	if (message) {
		await message
			.edit(buildTicketHeaderPayload(ticket, strings))
			.catch((err) => {
				log.warn(`Failed to update ticket header: ${err.message}`);
				message = null;
			});
	}
	if (!message) {
		message = await sendTicketHeader({ client, channel, ticket, prisma });
	}

	return { message, ticket, channel };
}

async function grantTicketAccess(channel, userId, { readHistory = true } = {}) {
	if (!channel || !userId) return;
	if (channel.isThread?.()) {
		await channel.members.add(userId).catch(() => {});
		return;
	}
	await channel.permissionOverwrites
		.edit(userId, {
			ViewChannel: true,
			SendMessages: true,
			ReadMessageHistory: readHistory,
			AttachFiles: true,
			EmbedLinks: true,
		})
		.catch(() => {});
}

async function removeTicketAccess(channel, userId) {
	if (!channel || !userId) return;
	if (channel.isThread?.()) {
		await channel.members.remove(userId).catch(() => {});
		return;
	}
	await channel.permissionOverwrites.delete(userId).catch(() => {});
}

// Finds the guild's panel. Without an explicit name this falls back to the
// oldest panel, so renaming the default panel does not hide it.
async function getPanel(prisma, guildId, name = null) {
	const include = { options: { orderBy: { id: "asc" } } };
	const named = await prisma.ticketPanel
		.findUnique({
			where: { guildId_name: { guildId, name: name || DEFAULT_PANEL_NAME } },
			include,
		})
		.catch(() => null);
	if (named || name) return named;
	return prisma.ticketPanel
		.findFirst({ where: { guildId }, orderBy: { createdAt: "asc" }, include })
		.catch(() => null);
}

async function getOptionForm(prisma, option) {
	if (!option?.formId) return null;
	return prisma.ticketForm.findUnique({
		where: { id: option.formId },
		include: { fields: { orderBy: { order: "asc" } } },
	});
}

// Adds a question to an option's form, creating and attaching the form if needed.
async function addFormQuestion(prisma, guildId, option, { question, required = true, formName = "default" }) {
	const label = String(question ?? "").trim();
	if (!label) return { error: "Enter a question." };
	if (label.length > MAX_FORM_QUESTION_LENGTH) {
		return { error: `Questions must be ${MAX_FORM_QUESTION_LENGTH} characters or fewer.` };
	}
	let form = await getOptionForm(prisma, option);
	if (!form) {
		form = await prisma.ticketForm.upsert({
			where: { guildId_name: { guildId, name: formName } },
			create: { guildId, name: formName, title: "Support Request" },
			update: {},
			include: { fields: { orderBy: { order: "asc" } } },
		});
	}
	if (option.formId !== form.id) {
		await prisma.ticketOption.update({ where: { id: option.id }, data: { formId: form.id } });
	}
	if (form.fields.length >= MAX_FORM_QUESTIONS) {
		return { error: `A ticket form can have at most ${MAX_FORM_QUESTIONS} questions.` };
	}
	const order = Math.max(0, ...form.fields.map((field) => field.order || 0)) + 1;
	const field = await prisma.ticketFormField.create({
		data: {
			formId: form.id,
			key: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
			label,
			type: "short_text",
			required: required !== false,
			order,
		},
	});
	return { field, form };
}

async function getPanelById(prisma, guildId, panelId) {
	return prisma.ticketPanel.findFirst({
		where: { id: panelId, guildId },
		include: { options: true },
	});
}

async function getTicketForChannel(prisma, guildId, channelId) {
	return prisma.ticket.findFirst({
		where: {
			guildId,
			channelId,
			status: { in: ACTIVE_STATUSES },
		},
		include: { option: true, panel: true },
	});
}

async function getTicketByChannel(prisma, guildId, channelId) {
	return prisma.ticket.findFirst({
		where: { guildId, channelId },
		orderBy: { createdAt: "desc" },
		include: { option: true, panel: true },
	});
}

async function ensureSupportRole(guild) {
	let role = guild.roles.cache.find(
		(item) =>
			!item.managed &&
			item.name.toLowerCase() === DEFAULT_SUPPORT_ROLE_NAME.toLowerCase(),
	);
	if (role) return role;

	role = await guild.roles.create({
		name: DEFAULT_SUPPORT_ROLE_NAME,
		color: 0x5865f2,
		mentionable: true,
		permissions: 0n,
		reason: "Ticket system setup",
	});
	return role;
}

async function applyPanelPermissions({ client, guild, channel, supportRole }) {
	const everyone = guild.roles.everyone;
	await channel.permissionOverwrites
		.edit(everyone, {
			ViewChannel: true,
			ReadMessageHistory: true,
			SendMessages: false,
			AddReactions: false,
			CreatePublicThreads: false,
			CreatePrivateThreads: false,
			SendMessagesInThreads: false,
		})
		.catch(() => {});

	await channel.permissionOverwrites
		.edit(client.user.id, {
			ViewChannel: true,
			SendMessages: true,
			ReadMessageHistory: true,
			ManageMessages: true,
		})
		.catch(() => {});

	if (supportRole) {
		await channel.permissionOverwrites
			.edit(supportRole.id, {
				ViewChannel: true,
				ReadMessageHistory: true,
				SendMessages: false,
			})
			.catch(() => {});
	}
}

async function resolvePanelChannel({ guild, panel }) {
	if (panel.channelId) {
		const cached = guild.channels.cache.get(panel.channelId);
		if (cached?.type === ChannelType.GuildText) return cached;
		const fetched = await guild.channels.fetch(panel.channelId).catch(() => null);
		if (fetched?.type === ChannelType.GuildText) return fetched;
	}
	return null;
}

async function findPanelMessage({ client, channel, panel }) {
	if (panel.messageId) {
		const message = await channel.messages.fetch(panel.messageId).catch(() => null);
		if (message) return message;
	}

	const pinned = await channel.messages.fetchPins().catch(() => null);
	const message = pinned?.items.find(
		(pin) =>
			pin.message.author?.id === client.user.id &&
			pin.message.components?.length,
	)?.message;
	return message || null;
}

async function refreshPanel({ client, guild, prisma, panel, panelChannel = null }) {
	const freshPanel =
		(await prisma.ticketPanel.findUnique({
			where: { id: panel.id },
			include: { options: true },
		})) || panel;
	const channel = panelChannel || (await resolvePanelChannel({ guild, panel: freshPanel }));
	if (!channel) return { error: "Panel channel not found." };

	const theme = (key, vars) =>
		renderGuildThemeMessage(prisma, freshPanel.guildId, key, vars);
	const strings = {
		title: `## ${freshPanel.name || DEFAULT_PANEL_NAME} Tickets`,
		description:
			"Open a private ticket below and a member of our support team will assist you.",
		placeholder: await theme("ticketPanelPlaceholder"),
	};

	let message = await findPanelMessage({ client, channel, panel: freshPanel });
	if (message) {
		await message
			.edit(panelPayload(freshPanel, freshPanel.options, strings))
			.catch(() => {
				message = null;
			});
	}

	if (!message) {
		message = await channel.send(
			panelPayload(freshPanel, freshPanel.options, strings),
		);
		await message.pin().catch(() => {});
	}

	await prisma.ticketPanel.update({
		where: { id: freshPanel.id },
		data: { channelId: channel.id, messageId: message.id },
	});

	return { message, channel, panel: freshPanel };
}

async function setupGuild({ client, guild, prisma, category = null }) {
	await guild.channels.fetch().catch(() => {});

	const existingPanel = await getPanel(prisma, guild.id);
	let cat = category;
	if (cat && cat.type !== ChannelType.GuildCategory) cat = null;

	if (!cat && existingPanel?.categoryId) {
		const configured = guild.channels.cache.get(existingPanel.categoryId);
		if (configured?.type === ChannelType.GuildCategory) cat = configured;
	}

	if (!cat) {
		cat = guild.channels.cache.find(
			(channel) =>
				channel.type === ChannelType.GuildCategory &&
				channel.name.toLowerCase() === DEFAULT_CATEGORY_NAME.toLowerCase(),
		);
	}

	if (!cat) {
		cat = await guild.channels.create({
			name: DEFAULT_CATEGORY_NAME,
			type: ChannelType.GuildCategory,
			reason: "Ticket system setup",
		});
	}

	const supportRole = await ensureSupportRole(guild);

	const panel = await prisma.ticketPanel.upsert({
		where: {
			guildId_name: { guildId: guild.id, name: existingPanel?.name || DEFAULT_PANEL_NAME },
		},
		create: {
			guildId: guild.id,
			name: DEFAULT_PANEL_NAME,
			categoryId: cat.id,
			mode: "channel",
			maxOpen: 1,
		},
		update: {
			categoryId: cat.id,
			mode: "channel",
		},
	});

	let option = await prisma.ticketOption.upsert({
		where: {
			panelId_name: { panelId: panel.id, name: DEFAULT_OPTION_NAME },
		},
		create: {
			panelId: panel.id,
			name: DEFAULT_OPTION_NAME,
			label: DEFAULT_OPTION_LABEL,
			style: ButtonStyle.Primary,
			emoji: "\u{1F3AB}",
			categoryId: cat.id,
			supportRoles: [supportRole.id],
		},
		update: {
			categoryId: cat.id,
		},
	});

	if (!option.supportRoles?.length) {
		option = await prisma.ticketOption.update({
			where: { id: option.id },
			data: { supportRoles: [supportRole.id] },
		});
	}

	let panelChannel = await resolvePanelChannel({ guild, panel });
	if (!panelChannel) {
		panelChannel = guild.channels.cache.find(
			(channel) =>
				channel.type === ChannelType.GuildText &&
				channel.parentId === cat.id &&
				(channel.topic === PANEL_TOPIC ||
					channel.name.toLowerCase() === DEFAULT_PANEL_CHANNEL_NAME),
		);
	}

	if (!panelChannel) {
		panelChannel = await guild.channels.create({
			name: DEFAULT_PANEL_CHANNEL_NAME,
			type: ChannelType.GuildText,
			parent: cat.id,
			topic: PANEL_TOPIC,
			reason: "Ticket support panel",
		});
	} else {
		if (panelChannel.topic !== PANEL_TOPIC) {
			await panelChannel.setTopic(PANEL_TOPIC).catch(() => {});
		}
		if (panelChannel.parentId !== cat.id) {
			await panelChannel.setParent(cat.id, { lockPermissions: false }).catch(() => {});
		}
	}

	await applyPanelPermissions({ client, guild, channel: panelChannel, supportRole });
	const refreshed = await refreshPanel({
		client,
		guild,
		prisma,
		panel: { ...panel, channelId: panelChannel.id },
		panelChannel,
	});
	if (refreshed?.error) throw new Error(refreshed.error);

	return {
		category: cat,
		supportRole,
		panel: refreshed.panel,
		option,
		panelChannel,
		panelMessage: refreshed.message,
	};
}

async function createTicketUnlocked({ client, guild, creator, prisma, panelId, optionId, formData = null }) {
	const panel = await getPanelById(prisma, guild.id, panelId);
	if (!panel) return { error: "Ticket panel not found. Run `tickets setup`." };
	if (panel.mode === "thread") {
		return { error: "Thread-mode tickets are not supported. Run `tickets setup` to use channel mode." };
	}

	const option = optionId
		? panel.options.find((item) => item.id === optionId)
		: panel.options[0];
	if (!option) return { error: "No ticket options are configured. Run `tickets setup`." };

	const activeTickets = await prisma.ticket.findMany({
		where: {
			guildId: guild.id,
			panelId: panel.id,
			ownerId: creator.id,
			status: { in: ACTIVE_STATUSES },
		},
		orderBy: { createdAt: "asc" },
	});
	const maxOpen = Number(panel.maxOpen) > 0 ? Number(panel.maxOpen) : 0;
	if (maxOpen && activeTickets.length >= maxOpen) {
		const message =
			activeTickets.length === 1
				? `You already have an open ticket: ${channelMention(activeTickets[0].channelId)}`
				: `You already have ${activeTickets.length} open tickets. Close one before opening another.`;
		return { error: message, channelId: activeTickets[0].channelId };
	}

	const supportRoleIds = (option.supportRoles || []).filter((roleId) =>
		guild.roles.cache.has(roleId),
	);
	const parentId = option.categoryId || panel.categoryId;
	const parent = parentId ? guild.channels.cache.get(parentId) : null;
	const ticketNumber = (await prisma.ticket.count({ where: { guildId: guild.id } })) + 1;
	const cleanUsername = String(creator.username || "user")
		.toLowerCase()
		.replace(/[^a-z0-9-]/g, "-")
		.replace(/-+/g, "-")
		.slice(0, 60) || "user";

	const channel = await guild.channels
		.create({
			name: `ticket-${ticketNumber}-${cleanUsername}`.slice(0, 100),
			type: ChannelType.GuildText,
			parent: parent?.type === ChannelType.GuildCategory ? parent.id : null,
			topic: `Ticket #${ticketNumber} for ${creator.username || creator.id}`,
			reason: `Ticket opened by ${creator.username || creator.id}`,
			permissionOverwrites: [
				{
					id: guild.roles.everyone.id,
					deny: [PermissionFlagsBits.ViewChannel],
				},
				{
					id: creator.id,
					allow: [
						PermissionFlagsBits.ViewChannel,
						PermissionFlagsBits.SendMessages,
						PermissionFlagsBits.ReadMessageHistory,
						PermissionFlagsBits.AttachFiles,
						PermissionFlagsBits.EmbedLinks,
					],
				},
				...supportRoleIds.map((roleId) => ({
					id: roleId,
					allow: [
						PermissionFlagsBits.ViewChannel,
						PermissionFlagsBits.SendMessages,
						PermissionFlagsBits.ReadMessageHistory,
						PermissionFlagsBits.ManageMessages,
					],
				})),
				{
					id: client.user.id,
					allow: [
						PermissionFlagsBits.ViewChannel,
						PermissionFlagsBits.SendMessages,
						PermissionFlagsBits.ReadMessageHistory,
						PermissionFlagsBits.ManageChannels,
						PermissionFlagsBits.ManageMessages,
						PermissionFlagsBits.AttachFiles,
						PermissionFlagsBits.EmbedLinks,
					],
				},
			],
		})
		.catch((err) => {
			log.error(`Failed to create ticket channel: ${err.message}`);
			return null;
		});

	if (!channel) return { error: "Failed to create the ticket channel." };

	let ticket;
	try {
		ticket = await prisma.ticket.create({
			data: {
				guildId: guild.id,
				panelId: panel.id,
				optionId: option.id,
				channelId: channel.id,
				ownerId: creator.id,
				status: "open",
				subject: option.label,
				formData: formData?.length ? formData : undefined,
			},
		});
	} catch (err) {
		log.error(`Failed to save ticket: ${err.message}`);
		await channel.delete().catch(() => {});
		return { error: "Failed to save the ticket." };
	}

	const hydratedTicket = { ...ticket, option, panel };
	const header = await sendTicketHeader({
		client,
		channel,
		ticket: hydratedTicket,
		prisma,
	});

	if (supportRoleIds.length) {
		const supportMentions = supportRoleIds.map((roleId) => `${roleMention(roleId)}`).join(" ");
		await channel
			.send({
				content: await renderGuildThemeMessage(
					prisma,
					guild.id,
					"ticketSupportNotice",
					{ mentions: supportMentions },
					`${supportMentions} a new ticket needs support.`,
				),
				allowedMentions: { roles: supportRoleIds },
			})
			.catch(() => {});
	}

	return {
		channelId: channel.id,
		ticketId: ticket.id,
		ticketNumber,
		optionLabel: option.label,
		headerMessageId: header?.id || null,
	};
}

async function createTicket(options) {
	const key = `${options.guild.id}:${options.creator.id}:${options.panelId || "default"}`;
	if (creatingTickets.has(key)) {
		return { error: "You are already opening a ticket. Please wait a moment." };
	}
	creatingTickets.add(key);
	try {
		return await createTicketUnlocked(options);
	} finally {
		creatingTickets.delete(key);
	}
}

async function claimTicket({ client, guild, prisma, ticketId, claimer }) {
	const initial = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: guild.id },
		include: { option: true, panel: true },
	});
	if (!initial) return { error: "Ticket not found." };
	if (initial.status === "closed" || initial.status === "deleted") {
		return { error: "This ticket is already closed." };
	}
	if (initial.claimedById === claimer.id) {
		return { error: "You have already claimed this ticket.", ticket: initial };
	}
	if (initial.status === "claimed" || initial.claimedById) {
		return {
			error: initial.claimedById
				? `This ticket is already claimed by ${userMention(initial.claimedById)}.`
				: "This ticket is already claimed.",
			ticket: initial,
		};
	}

	const result = await prisma.ticket.updateMany({
		where: { id: ticketId, guildId: guild.id, status: "open" },
		data: { status: "claimed", claimedById: claimer.id },
	});
	if (!result.count) {
		const current = await prisma.ticket.findFirst({
			where: { id: ticketId, guildId: guild.id },
		});
		if (current?.status === "closed" || current?.status === "deleted") {
			return { error: "This ticket is already closed." };
		}
		if (current?.claimedById === claimer.id) {
			return { error: "You have already claimed this ticket.", ticket: current };
		}
		return {
			error: current?.claimedById
				? `This ticket is already claimed by ${userMention(current.claimedById)}.`
				: "This ticket could not be claimed. Please refresh and try again.",
		};
	}

	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: guild.id },
		include: { option: true, panel: true },
	});
	const channel = await resolveTicketChannel(guild, ticket);
	if (channel) {
		await grantTicketAccess(channel, claimer.id);
		await updateTicketHeader({ client, guild, prisma, ticketId });
		await channel
			.send(buildMessage(`🎫 Ticket claimed by ${userMention(claimer.id)}.`, 0x57f287))
			.catch(() => {});
	}

	return { ticket, channel };
}

async function unclaimTicket({ client, guild, prisma, ticketId, actor }) {
	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: guild.id },
		include: { option: true, panel: true },
	});
	if (!ticket) return { error: "Ticket not found." };
	if (ticket.status === "closed" || ticket.status === "deleted") {
		return { error: "This ticket is already closed." };
	}
	if (ticket.status !== "claimed" || !ticket.claimedById) {
		return { error: "This ticket is not claimed." };
	}
	if (ticket.claimedById !== actor?.id && !isSupportMember(actor, ticket.option)) {
		return { error: "Only support staff or the assigned member can release this ticket." };
	}

	const assignedTo = ticket.claimedById;
	const result = await prisma.ticket.updateMany({
		where: {
			id: ticketId,
			guildId: guild.id,
			status: "claimed",
			claimedById: assignedTo,
		},
		data: { status: "open", claimedById: null },
	});
	if (!result.count) {
		const current = await prisma.ticket.findFirst({
			where: { id: ticketId, guildId: guild.id },
		});
		if (current?.status === "closed" || current?.status === "deleted") {
			return { error: "This ticket is already closed." };
		}
		return { error: "This ticket is no longer claimed by that member." };
	}

	const updated = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: guild.id },
		include: { option: true, panel: true },
	});
	const channel = await resolveTicketChannel(guild, updated);
	if (channel) {
		if (assignedTo !== updated.ownerId) {
			await removeTicketAccess(channel, assignedTo);
		}
		await updateTicketHeader({ client, guild, prisma, ticketId });
		await channel
			.send(buildMessage(`🎫 Ticket released by ${userMention(actor.id)}.`, 0x5865f2))
			.catch(() => {});
	}

	return { ticket: updated, channel };
}

async function closeTicket({ client, guild, prisma, ticketId, channelId, closedBy, reason }) {
	const ticket = ticketId
		? await prisma.ticket.findFirst({
				where: { id: ticketId, guildId: guild.id },
				include: { option: true, panel: true },
			})
		: await getTicketForChannel(prisma, guild.id, channelId);

	if (!ticket) return { error: "Ticket not found." };
	if (ticket.status === "closed" || ticket.status === "deleted") {
		return { error: "Ticket is already closed." };
	}

	const closeReason = reason ? String(reason).trim().slice(0, MAX_CLOSE_REASON) || null : null;
	const result = await prisma.ticket.updateMany({
		where: {
			id: ticket.id,
			guildId: guild.id,
			status: { in: ACTIVE_STATUSES },
		},
		data: {
			status: "closed",
			closedAt: new Date(),
			closedById: closedBy,
			closeReason,
		},
	});
	if (!result.count) {
		return { error: "Ticket is already closed." };
	}

	const updated = await prisma.ticket.findFirst({
		where: { id: ticket.id, guildId: guild.id },
		include: { option: true, panel: true },
	});
	const channel = await resolveTicketChannel(guild, updated);
	let transcriptSent = false;

	if (channel) {
		await updateTicketHeader({ client, guild, prisma, ticketId: ticket.id });
		await channel
			.send(
				buildMessage(
					`🔒 Ticket closed by ${userMention(closedBy)}${closeReason ? ` — ${closeReason}` : ""}.`,
					0xe05252,
				),
			)
			.catch(() => {});

		const transcript = await generateTranscript(guild, ticket.channelId).catch((err) => {
			log.error(`Failed to generate close transcript: ${err.message}`);
			return null;
		});
		if (transcript && !transcript.error) {
			const attachment = buildTranscriptAttachment(transcript, `ticket-${ticket.id}.txt`);
			transcriptSent = Boolean(
				await channel
					.send({
						content: "📜 Ticket transcript attached.",
						files: [attachment],
						allowedMentions: { parse: [] },
					})
					.catch(() => null),
			);
		}

		if (channel.isThread?.()) {
			await channel.setLocked(true).catch(() => {});
			await channel.setArchived(true).catch(() => {});
		} else {
			await channel.permissionOverwrites
				.edit(ticket.ownerId, {
					ViewChannel: false,
					SendMessages: false,
				})
				.catch(() => {});
			if (closedBy !== ticket.ownerId) {
				await channel.permissionOverwrites
					.edit(closedBy, {
						ViewChannel: true,
						SendMessages: true,
						ReadMessageHistory: true,
					})
					.catch(() => {});
			}
		}
	}

	return {
		success: true,
		ticket: updated,
		transcript: transcriptSent,
	};
}

async function reopenTicket({ client, guild, prisma, ticketId, reopenedBy }) {
	const ticket = await prisma.ticket.findFirst({
		where: { id: ticketId, guildId: guild.id },
		include: { option: true, panel: true },
	});
	if (!ticket) return { error: "Ticket not found." };
	if (ticket.status !== "closed") {
		return { error: "Only closed tickets can be reopened." };
	}

	const result = await prisma.ticket.updateMany({
		where: { id: ticket.id, guildId: guild.id, status: "closed" },
		data: {
			status: "open",
			claimedById: null,
			closedAt: null,
			closedById: null,
			closeReason: null,
		},
	});
	if (!result.count) {
		return { error: "This ticket could not be reopened." };
	}

	const updated = await prisma.ticket.findFirst({
		where: { id: ticket.id, guildId: guild.id },
		include: { option: true, panel: true },
	});
	const channel = await resolveTicketChannel(guild, updated);
	if (channel) {
		if (channel.isThread?.()) {
			await channel.setArchived(false).catch(() => {});
			await channel.setLocked(false).catch(() => {});
		}
		await grantTicketAccess(channel, ticket.ownerId);
		await updateTicketHeader({ client, guild, prisma, ticketId: ticket.id });
		await channel
			.send(buildMessage(`🔓 Ticket reopened by ${userMention(reopenedBy)}.`, 0x57f287))
			.catch(() => {});
	}

	return { ticket: updated, channel };
}

async function generateTranscript(guild, channelId) {
	const channel = await resolveGuildChannel(guild, channelId);
	if (!channel || (channel.isTextBased && !channel.isTextBased())) {
		return { error: "Channel not found or not text-based." };
	}

	const collected = [];
	let before;
	while (collected.length < MAX_TRANSCRIPT_MESSAGES) {
		const limit = Math.min(100, MAX_TRANSCRIPT_MESSAGES - collected.length);
		const fetchOptions = { limit };
		if (before) fetchOptions.before = before;
		const batch = await channel.messages.fetch(fetchOptions).catch(() => null);
		if (!batch?.size) break;
		const messages = [...batch.values()];
		collected.push(...messages);
		before = messages[messages.length - 1].id;
		if (messages.length < limit) break;
	}

	const ordered = collected.reverse();
	const header = [
		`Ticket transcript for #${channel.name || channel.id}`,
		`Generated: ${new Date().toISOString()}`,
		`Messages: ${ordered.length}`,
		"",
	].join("\n");
	const lines = [];
	let bytes = Buffer.byteLength(header, "utf8");
	let truncated = false;

	for (const message of ordered) {
		const createdAt = new Date(message.createdTimestamp || Date.now()).toISOString();
		const author = message.author?.tag || message.author?.username || message.author?.id || "Unknown";
		const attachmentCount = message.attachments?.size || 0;
		const rawContent = String(message.content || "").trim();
		const content =
			rawContent ||
			(attachmentCount ? "[attachment]" : message.embeds?.length ? "[embed]" : "[no text]");
		const suffix = attachmentCount ? ` [${attachmentCount} attachment(s)]` : "";
		const line = `[${createdAt}] ${author}: ${content.replace(/\n/g, "\n  ")}${suffix}`;
		const size = Buffer.byteLength(line + "\n", "utf8");
		if (bytes + size > MAX_TRANSCRIPT_BYTES) {
			truncated = true;
			break;
		}
		lines.push(line);
		bytes += size;
	}

	const footer = truncated
		? `\n[Transcript truncated at ${lines.length} messages or ${MAX_TRANSCRIPT_BYTES} bytes]`
		: "";
	const transcript = `${header}${lines.join("\n")}${footer}\n`;

	return {
		transcript,
		messageCount: lines.length,
		truncated,
		bytes: Buffer.byteLength(transcript, "utf8"),
	};
}

function buildTranscriptAttachment(result, filename = "transcript.txt") {
	return new AttachmentBuilder(Buffer.from(result.transcript, "utf8"), {
		name: filename,
	});
}

module.exports = {
	DEFAULT_CATEGORY_NAME,
	DEFAULT_PANEL_NAME,
	DEFAULT_PANEL_CHANNEL_NAME,
	DEFAULT_OPTION_NAME,
	DEFAULT_OPTION_LABEL,
	DEFAULT_SUPPORT_ROLE_NAME,
	PANEL_TOPIC,
	ACTIVE_STATUSES,
	MAX_OPEN_LIMIT,
	MAX_FORM_QUESTIONS,
	MAX_FORM_QUESTION_LENGTH,
	getOptionForm,
	addFormQuestion,
	buildPanel,
	panelPayload,
	getPanel,
	getPanelById,
	getTicketForChannel,
	getTicketByChannel,
	setupGuild,
	refreshPanel,
	createTicket,
	claimTicket,
	unclaimTicket,
	closeTicket,
	reopenTicket,
	updateTicketHeader,
	generateTranscript,
	buildTranscriptAttachment,
	memberHasSupportRole,
	isSupportMember,
	canManageTicket,
	getGuildSupportRoleIds,
	isGuildSupportMember,
};
