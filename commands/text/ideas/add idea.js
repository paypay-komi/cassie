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
const {
	runIdeaClarification,
} = require("../../../lib/ideas/ideaClarifyFlow");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

function displayNameFor(message) {
	return sanitizeAuthorName(
		message.member?.displayName ||
			message.author.displayName ||
			message.author.username,
	);
}

function aiDataFor(validation) {
	return {
		aiResult: validation.result ?? null,
		aiReason: validation.reason ?? null,
		aiThoughts: validation.thinking ?? validation.thoughts ?? null,
		aiConfidence: validation.confidence ?? null,
		aiCategory: validation.category ?? null,
		aiImprovedIdea: validation.improved_idea ?? null,
		aiDuplicateOf: validation.duplicate_of ?? null,
	};
}

async function saveRejectedIdea({
	message,
	content,
	originalContent = null,
	validation,
	log,
}) {
	await db.prisma.idea
		.create({
			data: {
				authorId: message.author.id,
				content,
				originalContent,
				status: "rejected",
				rejectReason:
					validation.reason ?? "failed automated screening",
				rejectedBy: "auto",
				rejectedAt: new Date(),
				...aiDataFor(validation),
			},
		})
		.catch((err) => log.error("failed to save rejected idea:", err));

	let replyMsg = `❌ idea rejected: ${validation.reason}`;
	if (validation.duplicate_of)
		replyMsg += `\nalready suggested: *${validation.duplicate_of}*`;
	if (validation.improved_idea)
		replyMsg += `\ntry something like: *${validation.improved_idea}*`;
	return replyMsg;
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

		const hasClarifyingQuestions =
			Array.isArray(validation.questions) &&
			validation.questions.some((q) => q?.question);
		const vagueRejection =
			validation.result === "rejected" &&
			(validation.rejection_type === "vague" ||
				(validation.clarity !== "clear" && hasClarifyingQuestions));

		if (validation.result === "rejected" && !vagueRejection) {
			const replyMsg = await saveRejectedIdea({
				message,
				content: idea,
				validation,
				log,
			});
			return thinking.edit(replyMsg);
		}

		let finalIdea = idea;
		let originalContent = null;
		let finalValidation = validation;

		if (
			vagueRejection ||
			validation.clarity === "could_be_better" ||
			validation.clarity === "unclear"
		) {
			let clarification;
			try {
				clarification = await runIdeaClarification({
					message,
					idea,
					validation,
					thinking,
					log,
				});
			} catch (err) {
				log.error("Idea clarification flow failed:", err);
				clarification = { cancelled: true };
			}

			if (clarification.cancelled) {
				return thinking
					.edit(
						clarification.timedOut
							? "⏰ idea submission timed out."
							: "❌ idea submission cancelled.",
					)
					.catch(() => {});
			}

			finalIdea = clarification.content;
			originalContent = clarification.originalContent;

			if (vagueRejection && finalIdea === idea) {
				finalValidation = {
					...validation,
					result: "pending",
					reason: "author chose to submit the original wording after clarification",
				};
			}

			if (finalIdea !== idea) {
				try {
					const recheck = await validateIdea(finalIdea);
					if (recheck.result === "rejected") {
						const replyMsg = await saveRejectedIdea({
							message,
							content: finalIdea,
							originalContent,
							validation: recheck,
							log,
						});
						return thinking.edit(replyMsg);
					}
					finalValidation = recheck;
				} catch (err) {
					log.warn("Could not revalidate improved idea:", err);
				}
			}
		}

		const finalStatus =
			finalValidation.result === "approved" ? "approved" : "pending";
		const finalAiData = {
			...aiDataFor(finalValidation),
			aiImprovedIdea:
				originalContent && finalIdea !== idea
					? finalIdea
					: (finalValidation.improved_idea ?? validation.improved_idea ?? null),
		};

		try {
			const created = await db.prisma.idea.create({
				data: {
					authorId: message.author.id,
					content: finalIdea,
					originalContent,
					status: finalStatus,
					...finalAiData,
					...(finalStatus === "approved" && {
						approvedBy: "auto",
						approvedAt: new Date(),
					}),
				},
			});

			const baseText =
				finalStatus === "approved"
					? "✅ idea submitted and approved!"
					: `⏳ idea submitted but is pending mod review${finalValidation.reason ? `: ${finalValidation.reason}` : ""}!`;
			const improvedNote =
				originalContent && finalIdea !== idea
					? "\n\n✨ I used your clarified version."
					: "";

			await askNameVisibility(
				thinking,
				created,
				message,
				baseText + improvedNote,
			);
			bustIdeaCache();
		} catch (err) {
			log.error("Error submitting idea:", err);
			thinking.edit("failed to submit idea, try again later");
		}
	},
};
