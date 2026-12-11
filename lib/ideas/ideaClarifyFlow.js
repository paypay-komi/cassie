const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} = require("discord.js");
const { rewriteIdea } = require("./ideaAssist");

const FLOW_TIMEOUT = 10 * 60 * 1000;
const MAX_QUESTIONS = 3;

const FALLBACK_QUESTIONS = [
	{ question: "What exactly should this feature do?" },
	{ question: "Who is this mainly for?" },
	{ question: "How should it work in practice?" },
];

function cleanQuestions(questions) {
	if (!Array.isArray(questions)) return [];
	return questions
		.filter(
			(q) =>
				q &&
				typeof q.question === "string" &&
				q.question.trim().length > 0,
		)
		.slice(0, MAX_QUESTIONS)
		.map((q) => ({
			question: q.question.trim().slice(0, 300),
			options: Array.isArray(q.options)
				? q.options
						.filter((o) => typeof o === "string" && o.trim())
						.map((o) => o.trim().slice(0, 80))
						.slice(0, 4)
				: [],
		}));
}

function buildQuestionPayload(question, index, total, options) {
	const buttons = options.map((option, optionIndex) =>
		new ButtonBuilder()
			.setCustomId(`idea_q_${optionIndex}`)
			.setLabel(option)
			.setStyle(ButtonStyle.Secondary),
	);
	buttons.push(
		new ButtonBuilder()
			.setCustomId("idea_q_skip")
			.setLabel("Skip")
			.setStyle(ButtonStyle.Secondary),
	);

	const components =
		buttons.length > 0
			? [new ActionRowBuilder().addComponents(...buttons)]
			: [];
	const hint = options.length
		? "Pick an option or type your own answer."
		: "Type your answer.";

	return {
		content: `**Question ${index + 1}/${total}:** ${question.question}\n\n${hint}`,
		components,
	};
}

function collectAnswer(channel, questionMessage, authorId, question) {
	const options = question.options || [];

	return new Promise((resolve) => {
		let settled = false;
		const messageCollector = channel.createMessageCollector({
			filter: (m) => m.author.id === authorId && !m.author.bot,
			time: FLOW_TIMEOUT,
		});
		const buttonCollector = questionMessage.createMessageComponentCollector({
			time: FLOW_TIMEOUT,
		});

		const finish = (result) => {
			if (settled) return;
			settled = true;
			messageCollector.stop();
			buttonCollector.stop();
			resolve(result);
		};

		messageCollector.on("collect", async (m) => {
			const text = m.content.trim();
			if (/^skip$/i.test(text)) {
				await questionMessage
					.edit({ content: "⏭️ Skipped.", components: [] })
					.catch(() => {});
				return finish({ skipped: true });
			}
			if (/^cancel$/i.test(text)) {
				await questionMessage
					.edit({ content: "❌ Cancelled.", components: [] })
					.catch(() => {});
				return finish({ cancelled: true });
			}
			await questionMessage
				.edit({
					content: `**${question.question}**\n> ${text}`,
					components: [],
				})
				.catch(() => {});
			finish({ answer: text });
		});

		buttonCollector.on("collect", async (interaction) => {
			if (!interaction.isButton()) return;
			if (interaction.user.id !== authorId) {
				return interaction
					.reply({
						content: "Only the person submitting the idea can answer.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
			}

			if (interaction.customId === "idea_q_skip") {
				await interaction.deferUpdate().catch(() => {});
				await questionMessage
					.edit({ content: "⏭️ Skipped.", components: [] })
					.catch(() => {});
				return finish({ skipped: true });
			}

			const optionIndex = Number.parseInt(
				interaction.customId.replace("idea_q_", ""),
				10,
			);
			const answer = options[optionIndex];
			if (!answer) return;

			await interaction.deferUpdate().catch(() => {});
			await questionMessage
				.edit({
					content: `**${question.question}**\n> ${answer}`,
					components: [],
				})
				.catch(() => {});
			finish({ answer });
		});

		messageCollector.on("end", (_, reason) => {
			if (!settled && reason === "time") finish({ timedOut: true });
		});
		buttonCollector.on("end", (_, reason) => {
			if (!settled && reason === "time") finish({ timedOut: true });
		});
	});
}

function buildPreviewPayload(improved, original) {
	const changed = improved.trim() !== original.trim();
	const buttons = [];
	if (changed)
		buttons.push(
			new ButtonBuilder()
				.setCustomId("idea_preview_improved")
				.setLabel("Submit improved")
				.setStyle(ButtonStyle.Success),
			new ButtonBuilder()
				.setCustomId("idea_preview_original")
				.setLabel("Submit original")
				.setStyle(ButtonStyle.Secondary),
		);
	else
		buttons.push(
			new ButtonBuilder()
				.setCustomId("idea_preview_improved")
				.setLabel("Submit idea")
				.setStyle(ButtonStyle.Success),
		);

	buttons.push(
		new ButtonBuilder()
			.setCustomId("idea_preview_edit")
			.setLabel("Edit")
			.setStyle(ButtonStyle.Primary),
		new ButtonBuilder()
			.setCustomId("idea_preview_cancel")
			.setLabel("Cancel")
			.setStyle(ButtonStyle.Danger),
	);

	return {
		content: `**Preview**\n\n${improved}\n\nSubmit this version?`,
		components: [new ActionRowBuilder().addComponents(...buttons)],
	};
}

function waitForPreview(previewMessage, authorId) {
	return new Promise((resolve) => {
		let settled = false;
		const collector = previewMessage.createMessageComponentCollector({
			time: FLOW_TIMEOUT,
		});

		const finish = (result) => {
			if (settled) return;
			settled = true;
			collector.stop();
			resolve(result);
		};

		collector.on("collect", async (interaction) => {
			if (!interaction.isButton()) return;
			if (interaction.user.id !== authorId) {
				return interaction
					.reply({
						content: "Only the person submitting the idea can choose this.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
			}

			if (interaction.customId === "idea_preview_improved") {
				await interaction
					.update({ content: "✅ Submitting...", components: [] })
					.catch(() => {});
				return finish({ type: "improved" });
			}
			if (interaction.customId === "idea_preview_original") {
				await interaction
					.update({
						content: "✅ Submitting your original idea...",
						components: [],
					})
					.catch(() => {});
				return finish({ type: "original" });
			}
			if (interaction.customId === "idea_preview_edit") {
				await interaction
					.update({
						content: "✏️ Send the final text you want to submit.",
						components: [],
					})
					.catch(() => {});
				return finish({ type: "edit" });
			}
			if (interaction.customId === "idea_preview_cancel") {
				await interaction
					.update({ content: "❌ Idea submission cancelled.", components: [] })
					.catch(() => {});
				return finish({ type: "cancel" });
			}
		});

		collector.on("end", (_, reason) => {
			if (!settled && reason === "time") finish({ type: "timeout" });
		});
	});
}

async function cleanupThread(thread) {
	if (!thread) return;
	try {
		await thread.delete();
	} catch {
		await thread.setArchived(true).catch(() => {});
	}
}

async function openDestination(message, idea, log) {
	try {
		if (typeof message.startThread === "function") {
			const thread = await message.startThread({
				name: `Idea: ${idea.slice(0, 80)}`,
				autoArchiveDuration: 60,
				reason: "Clarifying an idea submission",
			});
			try {
				await thread.send(
					"Let's make this idea clearer. I'll ask up to 3 quick questions.",
				);
				return { channel: thread, thread };
			} catch (err) {
				log.warn("Could not send in idea thread, falling back:", err);
				await cleanupThread(thread);
			}
		}
	} catch (err) {
		log.warn("Could not create idea thread, falling back:", err);
	}

	try {
		const dm = await message.author.createDM();
		await dm.send(
			"Let's make this idea clearer. I'll ask up to 3 quick questions.",
		);
		return { channel: dm, dm };
	} catch (err) {
		log.warn("Could not DM idea author, falling back to channel:", err);
	}

	return { channel: message.channel };
}

async function runIdeaClarification({
	message,
	idea,
	validation,
	thinking,
	log,
}) {
	let questions = cleanQuestions(validation.questions);
	if (!questions.length) questions = cleanQuestions(FALLBACK_QUESTIONS);

	const destination = await openDestination(message, idea, log);
	const { channel, thread, dm } = destination;

	try {
		if (thread) {
			await thinking
				.edit(
					`I have a few questions to make this idea clearer — continue in <#${thread.id}>.`,
				)
				.catch(() => {});
		} else if (dm) {
			await thinking
				.edit(
					"I have a few questions to make this idea clearer — check your DMs.",
				)
				.catch(() => {});
		} else {
			await thinking
				.edit("I have a few questions to make this idea clearer.")
				.catch(() => {});
		}

		const qa = [];
		for (let index = 0; index < questions.length; index++) {
			const question = questions[index];
			const payload = buildQuestionPayload(
				question,
				index,
				questions.length,
				question.options,
			);
			let questionMessage;
			try {
				questionMessage = await channel.send(payload);
			} catch (err) {
				log.error("Failed to send clarification question:", err);
				return { cancelled: true };
			}

			const result = await collectAnswer(
				channel,
				questionMessage,
				message.author.id,
				question,
			);
			if (result.timedOut) return { cancelled: true, timedOut: true };
			if (result.cancelled) return { cancelled: true };
			qa.push({
				question: question.question,
				answer: result.skipped ? null : result.answer,
			});
		}

		let improved = idea;
		if (qa.some((item) => item.answer)) {
			try {
				improved = await rewriteIdea(idea, qa);
			} catch (err) {
				log.warn("Idea rewrite failed, using original:", err);
			}
		}
		if (!improved || !improved.trim()) improved = idea;

		while (true) {
			let previewMessage;
			try {
				previewMessage = await channel.send(
					buildPreviewPayload(improved, idea),
				);
			} catch (err) {
				log.error("Failed to send idea preview:", err);
				return { cancelled: true };
			}

			const choice = await waitForPreview(
				previewMessage,
				message.author.id,
			);
			if (choice.type === "timeout")
				return { cancelled: true, timedOut: true };
			if (choice.type === "cancel") return { cancelled: true };
			if (choice.type === "original")
				return { content: idea, originalContent: null };
			if (choice.type === "improved")
				return {
					content: improved,
					originalContent:
						improved.trim() === idea.trim() ? null : idea,
				};

			if (choice.type === "edit") {
				const collected = await channel
					.awaitMessages({
						filter: (m) =>
							m.author.id === message.author.id && !m.author.bot,
						max: 1,
						time: FLOW_TIMEOUT,
					})
					.catch(() => null);
				const edited = collected?.first();
				if (!edited) return { cancelled: true, timedOut: true };
				const text = edited.content.trim();
				if (/^cancel$/i.test(text)) return { cancelled: true };
				if (!text) return { cancelled: true };
				improved = text.slice(0, 1000);
			}
		}
	} finally {
		await cleanupThread(thread);
	}
}

module.exports = {
	runIdeaClarification,
	cleanQuestions,
	buildQuestionPayload,
	buildPreviewPayload,
};
