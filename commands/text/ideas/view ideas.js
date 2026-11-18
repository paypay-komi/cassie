const {
	PermissionsBitField,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
	TextDisplayBuilder,
	ContainerBuilder,
} = require("discord.js");
const db = require("../../../db");
const ideaBoard = require("../../../lib/ideas/ideaBoard");
const { bustIdeaCache } = require("../../../lib/ideas/validateIdea");
const { notifyIdeaAuthor } = require("../../../lib/ideas/ideaNotifications");

const PAGE_SIZE = 5;
const ACTIVE_VIEW = ideaBoard.ACTIVE_VIEW;
const COMPLETED_VIEW = ideaBoard.COMPLETED_VIEW;

function truncate(value, max = 1024) {
	const text = String(value ?? "");
	if (text.length <= max) return text;
	return `${text.slice(0, max - 3)}...`;
}

function componentId(userId, action, view, page, extra = "none") {
	return `ideaViewer_${userId}_${action}_${view}_${page}_${extra}`;
}

function parseComponentId(customId) {
	const [prefix, userId, action, view, page, ...extra] =
		customId.split("_");
	if (prefix !== "ideaViewer") return null;

	return {
		userId,
		action,
		view: view === COMPLETED_VIEW ? COMPLETED_VIEW : ACTIVE_VIEW,
		page: Number.parseInt(page, 10) || 1,
		extra: extra.join("_") || "none",
	};
}

function isOwner(source, userId) {
	return (source.client?.owners || []).includes(userId);
}

function buildIdeaContainer(idea, index, userId, view, page, owner) {
	const content = truncate(idea.content);
	const position = (page - 1) * PAGE_SIZE + index + 1;
	const lines = [`**Idea #${position}**`];

	if (view !== COMPLETED_VIEW) {
		lines[0] += ` · votes: ${idea.vote_score}`;
		lines.push(`Status: ${ideaBoard.statusLabel(idea.status)}`);
	}

	const author = ideaBoard.authorLine(idea);
	if (author) lines.push(author);
	lines.push(content);

	const container = new ContainerBuilder().addTextDisplayComponents(
		new TextDisplayBuilder().setContent(lines.join("\n")),
	);

	const actionRow = new ActionRowBuilder();

	if (view !== COMPLETED_VIEW) {
		const userVote = idea.votes?.find((vote) => vote.userId === userId);
		actionRow.addComponents(
			new ButtonBuilder()
				.setCustomId(
					componentId(userId, "upvote", view, page, idea.id),
				)
				.setLabel("👍")
				.setStyle(
					userVote?.value === 1
						? ButtonStyle.Success
						: ButtonStyle.Secondary,
				),
			new ButtonBuilder()
				.setCustomId(
					componentId(userId, "downvote", view, page, idea.id),
				)
				.setLabel("👎")
				.setStyle(
					userVote?.value === -1
						? ButtonStyle.Danger
						: ButtonStyle.Secondary,
				),
		);
	}

	if (owner) {
		actionRow.addComponents(
			new ButtonBuilder()
				.setCustomId(
					componentId(userId, "options", view, page, idea.id),
				)
				.setLabel("Options")
				.setStyle(ButtonStyle.Secondary),
		);
	}

	if (idea.content.length > 1024) {
		actionRow.addComponents(
			new ButtonBuilder()
				.setCustomId(componentId(userId, "full", view, page, idea.id))
				.setLabel("View full idea")
				.setStyle(ButtonStyle.Secondary),
		);
	}

	if (actionRow.components.length) {
		container.addActionRowComponents(actionRow);
	}

	return container;
}

function buildNavRow(userId, view, page, totalPages) {
	const nextView = view === ACTIVE_VIEW ? COMPLETED_VIEW : ACTIVE_VIEW;

	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(componentId(userId, "page", view, page, "prev"))
			.setLabel("⬅️")
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(totalPages <= 1),
		new ButtonBuilder()
			.setCustomId(componentId(userId, "page", view, page, "next"))
			.setLabel("➡️")
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(totalPages <= 1),
		new ButtonBuilder()
			.setCustomId(componentId(userId, "switch", nextView, 1))
			.setLabel(
				view === ACTIVE_VIEW ? "Already Added" : "Active Ideas",
			)
			.setStyle(ButtonStyle.Primary),
	);
}

async function buildBoard(userId, view, page, owner, notice) {
	const {
		ideas,
		page: safePage,
		totalPages,
	} = await db.ideas.getIdeasPage(page, userId, {
		pageSize: PAGE_SIZE,
		view,
		isOwner: owner,
	});

	const containers = ideas.map((idea, index) =>
		buildIdeaContainer(idea, index, userId, view, safePage, owner),
	);

	if (!ideas.length) {
		containers.push(
			new ContainerBuilder().addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					view === COMPLETED_VIEW
						? "No completed ideas yet."
						: "No ideas yet.",
				),
			),
		);
	}

	const footer = `-# page ${safePage}/${totalPages}`;
	containers.push(
		new ContainerBuilder().addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				notice ? `${notice}\n${footer}` : footer,
			),
		),
	);

	const nav = buildNavRow(userId, view, safePage, totalPages);

	return {
		components: [...containers, nav],
		ideas,
		page: safePage,
		totalPages,
	};
}

function buildFullIdeaView(idea, userId, view, page) {
	const lines = [
		`# Idea ${idea.id}`,
		`Status: ${ideaBoard.statusLabel(idea.status)}`,
	];
	const author = ideaBoard.authorLine(idea);
	if (author) lines.push(author);
	lines.push(truncate(idea.content, 3500));

	const container = new ContainerBuilder()
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(lines.join("\n")),
		)
		.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId(componentId(userId, "back", view, page))
					.setLabel("Back to Ideas")
					.setStyle(ButtonStyle.Danger),
			),
		);

	return container;
}

function buildOwnerDetail(idea, userId, view, page) {
	const lines = [
		`# Idea ${idea.id}`,
		`Status: ${ideaBoard.statusLabel(idea.status)}`,
	];
	const author = ideaBoard.authorLine(idea);
	if (author) lines.push(author);
	lines.push(truncate(idea.content, 3500));

	const actions = [
		["approve", "Approve", ButtonStyle.Success, "approved"],
		["working", "Working on it", ButtonStyle.Primary, "working"],
		["reject", "Reject", ButtonStyle.Danger, "rejected"],
		["complete", "Complete", ButtonStyle.Success, "completed"],
		["delete", "Delete", ButtonStyle.Danger, null],
	];

	const actionRow = new ActionRowBuilder().addComponents(
		...actions.map(([action, label, style, status]) =>
			new ButtonBuilder()
				.setCustomId(componentId(userId, action, view, page, idea.id))
				.setLabel(label)
				.setStyle(style)
				.setDisabled(status !== null && idea.status === status),
		),
	);

	const backRow = new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(componentId(userId, "back", view, page))
			.setLabel("Back to Ideas")
			.setStyle(ButtonStyle.Secondary),
	);

	return new ContainerBuilder()
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(lines.join("\n")),
		)
		.addActionRowComponents(actionRow, backRow);
}

function disableButtons(components) {
	for (const component of components || []) {
		if (Array.isArray(component.components)) {
			disableButtons(component.components);
		}
		if (typeof component.setDisabled === "function") {
			component.setDisabled(true);
		}
	}
}

module.exports = {
	commandId: "f200ef06-ef2c-4124-bbb6-17703f3da8fa",
	name: "view",
	description: "Browse and vote on submitted ideas",
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],
	parent: "idea",
	/**
	 * @param {import("discord.js").Message} message
	 * @param {string[]} args
	 */
	async execute(message) {
		const userId = message.author.id;
		const owner = isOwner(message, userId);
		let board = await buildBoard(userId, ACTIVE_VIEW, 1, owner);
		let lastComponents = board.components;

		const botMessage = await message.reply({
			flags: MessageFlags.IsComponentsV2,
			components: lastComponents,
			allowedMentions: { parse: [] },
		});

		const collector = botMessage.createMessageComponentCollector({
			idle: 120_000,
		});

		collector.on("collect", async (interaction) => {
			const parsed = parseComponentId(interaction.customId);
			if (!parsed) return;

			if (interaction.user.id !== userId) {
				return interaction.reply({
					content: "This is not your command. Run your own command.",
					flags: MessageFlags.Ephemeral,
				});
			}

			const actorIsOwner = isOwner(message, interaction.user.id);
			let notice = null;
			let targetView = parsed.view;
			let targetPage = parsed.page;

			try {
				if (parsed.action === "page") {
					targetPage += parsed.extra === "prev" ? -1 : 1;
				} else if (parsed.action === "switch") {
					targetView = parsed.view;
					targetPage = 1;
				} else if (
					parsed.action === "upvote" ||
					parsed.action === "downvote"
				) {
					if (parsed.view === COMPLETED_VIEW) {
						return interaction.reply({
							content: "Completed ideas cannot be voted on.",
							flags: MessageFlags.Ephemeral,
						});
					}
					await db.ideas.handleVote(
						userId,
						parsed.extra,
						parsed.action === "upvote" ? 1 : -1,
					);
				} else if (parsed.action === "full") {
					const idea = await db.ideas.getIdea(parsed.extra);
					if (!idea) {
						return interaction.reply({
							content: "That idea no longer exists.",
							flags: MessageFlags.Ephemeral,
						});
					}

					const components = [
						buildFullIdeaView(
							idea,
							userId,
							parsed.view,
							parsed.page,
						),
					];
					lastComponents = components;
					return interaction.update({
						flags: MessageFlags.IsComponentsV2,
						components,
						allowedMentions: { parse: [] },
					});
				} else if (parsed.action === "options") {
					if (!actorIsOwner) {
						return interaction.reply({
							content: "Only bot owners can manage ideas.",
							flags: MessageFlags.Ephemeral,
						});
					}

					const idea = await db.ideas.getIdea(parsed.extra);
					if (!idea) {
						return interaction.reply({
							content: "That idea no longer exists.",
							flags: MessageFlags.Ephemeral,
						});
					}

					const components = [
						buildOwnerDetail(
							idea,
							userId,
							parsed.view,
							parsed.page,
						),
					];
					lastComponents = components;
					return interaction.update({
						flags: MessageFlags.IsComponentsV2,
						components,
						allowedMentions: { parse: [] },
					});
				} else if (parsed.action === "back") {
					// Board is rebuilt below for the requested view/page.
				} else if (
					parsed.action === "delete" ||
					ideaBoard.statusFromAction(parsed.action)
				) {
					if (!actorIsOwner) {
						return interaction.reply({
							content: "Only bot owners can manage ideas.",
							flags: MessageFlags.Ephemeral,
						});
					}

					if (parsed.action === "delete") {
						const idea = await db.ideas.getIdea(parsed.extra);
						await db.prisma.idea.delete({
							where: { id: parsed.extra },
						});
						bustIdeaCache();
						void notifyIdeaAuthor(
							message.client,
							idea,
							"deleted",
						).catch(() => {});
						notice = `Deleted idea **${truncate(
							String(idea?.content || "unknown").split("\n")[0],
							40,
						)}**.`;
					} else {
						const status = ideaBoard.statusFromAction(
							parsed.action,
						);
						const updatedIdea = await db.ideas.setStatus(
							parsed.extra,
							status,
							interaction.user.id,
						);
						bustIdeaCache();
						void notifyIdeaAuthor(
							message.client,
							updatedIdea,
							status,
						).catch(() => {});
						notice =
							status === "completed"
								? "Idea completed and moved to **Already Added**."
								: `Idea marked **${ideaBoard.statusLabel(status)}**.`;
						if (status === "rejected") {
							notice = "Idea rejected and removed from the board.";
						}
					}
				} else {
					return;
				}

				board = await buildBoard(
					userId,
					targetView,
					targetPage,
					actorIsOwner,
					notice,
				);
				lastComponents = board.components;

				return interaction.update({
					flags: MessageFlags.IsComponentsV2,
					components: board.components,
					allowedMentions: { parse: [] },
				});
			} catch (error) {
				console.error("[Ideas] Failed to handle idea action:", error);
				return interaction
					.reply({
						content: "Something went wrong. Try again.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
			}
		});

		collector.on("end", async () => {
			disableButtons(lastComponents);
			await botMessage
				.edit({
					flags: MessageFlags.IsComponentsV2,
					components: lastComponents,
				})
				.catch(() => {});
		});
	},
};
