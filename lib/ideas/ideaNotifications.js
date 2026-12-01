const db = require("../../db");

const DM_COPY = {
	approved: {
		title: "✅ Idea approved",
		body: "Your idea was approved and is now on the idea board.",
	},
	working: {
		title: "🔨 Idea being worked on",
		body: "Your idea is now being worked on.",
	},
	rejected: {
		title: "❌ Idea rejected",
		body: "Your idea was rejected.",
	},
	completed: {
		title: "🎉 Idea added",
		body: "Your idea was marked completed and added to **Already Added**.",
	},
	deleted: {
		title: "🗑️ Idea deleted",
		body: "Your idea was deleted.",
	},
};

function excerpt(content, max = 180) {
	const text = String(content || "")
		.replace(/\s+/g, " ")
		.trim();
	if (text.length <= max) return text;
	return `${text.slice(0, max - 3)}...`;
}

function buildIdeaNotification(status, idea) {
	const copy = DM_COPY[status];
	if (!copy) return null;

	const lines = [`# ${copy.title}`, copy.body];
	const preview = excerpt(idea?.content);
	if (preview) lines.push(`> ${preview}`);
	lines.push("-# Run `c.optout ideas` to stop these DMs.");

	return lines.join("\n");
}

async function notifyIdeaAuthor(client, idea, status) {
	const content = buildIdeaNotification(status, idea);
	if (!content || !idea?.authorId) return false;

	const enabled = await db.ideas
		.getIdeaDmEnabled(idea.authorId)
		.catch(() => false);
	if (!enabled) return false;

	try {
		const user = await client.users
			.fetch(idea.authorId)
			.catch(() => null);
		if (!user) return false;

		const dm = await user.createDM().catch(() => null);
		if (!dm) return false;

		await dm.send({
			content,
			allowedMentions: { parse: [] },
		});
		return true;
	} catch {
		return false;
	}
}

module.exports = {
	buildIdeaNotification,
	notifyIdeaAuthor,
};
