const {
	PermissionsBitField,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} = require("discord.js");
const { getLogger } = require("../../../lib/logger");
const db = require("../../../db");
const {
	validateIdea,
	bustIdeaCache,
} = require("../../../lib/ideas/validateIdea.js");
const { sanitizeAuthorName } = require("../../../lib/ideas/ideaBoard");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

function displayNameFor(message) {
	return sanitizeAuthorName(
		message.member?.displayName ||
			message.author.displayName ||
			message.author.username,
	);
}

function askNameVisibility(thinking, created, message, baseText) {
	const authorId = message.author.id;
	const row = new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`ideaName_${created.id}_show_${authorId}`)
			.setLabel("Show my name")
			.setStyle(ButtonStyle.Success),
		new ButtonBuilder()
			.setCustomId(`ideaName_${created.id}_hide_${authorId}`)
			.setLabel("Keep anonymous")
			.setStyle(ButtonStyle.Secondary),
	);

	const collector = thinking.createMessageComponentCollector({
		time: 60_000,
	});
	let settled = false;

	collector.on("collect", async (interaction) => {
		if (!interaction.isButton()) return;

		if (interaction.user.id !== authorId) {
			return interaction.reply({
				content: "Only the person who submitted the idea can choose this.",
				flags: MessageFlags.Ephemeral,
			});
		}

		const show = interaction.customId.includes("_show_");
		const name = displayNameFor(message);

		try {
			await db.ideas.setAuthorVisibility(created.id, show, name);
		} catch {
			return interaction.reply({
				content: "Could not save your choice. Try again.",
				flags: MessageFlags.Ephemeral,
			});
		}

		settled = true;
		collector.stop();

		await interaction.update({
			content: show
				? `${baseText}\n\nYour name will be shown as **${name}**.`
				: `${baseText}\n\nYour idea will stay anonymous.`,
			components: [],
		});
	});

	collector.on("end", async () => {
		if (settled) return;
		await thinking
			.edit({
				content: `${baseText}\n\nNo response, so the idea will stay anonymous.`,
				components: [],
			})
			.catch(() => {});
	});

	return thinking.edit({
		content: `${baseText}\n\nDo you want your name shown next to this idea?`,
		components: [row],
	});
}

module.exports = {
	commandId: "5426e56e-0f41-4f5f-bf9c-c8bde8bb58be",
	name: "add",
	description: "adds an idea to the idea board",
	args: ArgsBuilder.create()
		.string("idea", { required: true, description: "Your idea" }),
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory],
	parent: "idea",

	/**
	 * @param {import("discord.js").Message} message
	 * @param {string[]} args
	 */
	async execute(message, args) {
		const log = getLogger("AddIdea");
		const idea = args.join(" ").trim();
		if (!idea)
			return message.reply(
				"must enter an idea e.g. `c.idea add random quote fetcher`",
			);

		const thinking = await message.reply("🤔 thinking...");

		let validation;
		try {
			validation = await validateIdea(idea);
		} catch (err) {
			log.error("Idea validation error:", err);
			return thinking.edit("❌ error validating idea, try again later");
		}

		const aiData = {
			aiResult: validation.result ?? null,
			aiReason: validation.reason ?? null,
			aiThoughts: validation.thoughts ?? null,
			aiConfidence: validation.confidence ?? null,
			aiCategory: validation.category ?? null,
			aiImprovedIdea: validation.improved_idea ?? null,
			aiDuplicateOf: validation.duplicate_of ?? null,
		};

		if (validation.result === "rejected") {
			await db.prisma.idea
				.create({
					data: {
						authorId: message.author.id,
						content: idea,
						status: "rejected",
						rejectReason:
							validation.reason ?? "failed automated screening",
						rejectedBy: "auto",
						rejectedAt: new Date(),
						...aiData,
					},
				})
				.catch((err) =>
					log.error("failed to save rejected idea:", err),
				);

			let replyMsg = `❌ idea rejected: ${validation.reason}`;
			if (validation.duplicate_of)
				replyMsg += `\nalready suggested: *${validation.duplicate_of}*`;
			if (validation.improved_idea)
				replyMsg += `\ntry something like: *${validation.improved_idea}*`;

			return thinking.edit(replyMsg);
		}

		const status =
			validation.result === "approved" ? "approved" : "pending";

		try {
			const created = await db.prisma.idea.create({
				data: {
					authorId: message.author.id,
					content: idea,
					status,
					...aiData,
					...(status === "approved" && {
						approvedBy: "auto",
						approvedAt: new Date(),
					}),
				},
			});

			const baseText =
				status === "approved"
					? "✅ idea submitted and approved!"
					: `⏳ idea submitted but is pending mod review${validation.reason ? `: ${validation.reason}` : ""}!`;

			await askNameVisibility(thinking, created, message, baseText);
			bustIdeaCache();
		} catch (err) {
			log.error("Error submitting idea:", err);
			thinking.edit("failed to submit idea, try again later");
		}
	},
};
