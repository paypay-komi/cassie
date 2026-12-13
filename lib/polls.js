const parseTime = require("./parseTime");
const { clampText, neuterPings } = require("./publicText");

function parsePoll(args) {
	const tokens = [...(args || [])];
	let duration = null;
	if (tokens[0] && /[smhd]/i.test(tokens[0])) {
		const parsed = parseTime(tokens[0]);
		if (parsed) {
			duration = parsed;
			tokens.shift();
		}
	}
	let multi = false;
	const rest = [];
	for (const token of tokens) {
		if (token === "--multi") multi = true;
		else rest.push(token);
	}
	const parts = rest.join(" ").split("|").map((s) => s.trim()).filter(Boolean);
	if (parts.length < 3) return { error: "usage" };
	const question = neuterPings(clampText(parts[0], 200));
	const options = parts.slice(1, 9).map((s) => neuterPings(clampText(s, 80))).filter(Boolean);
	if (!question || options.length < 2) return { error: "usage" };
	if (duration != null && (duration < 15_000 || duration > 14 * 24 * 60 * 60 * 1000)) {
		return { error: "time" };
	}
	return { question, options, duration, multi };
}

/** Single-choice votes replace the previous choice. Clicking it again removes it. */
function applyVote(votes, { userId, optionId, multi }) {
	const mine = votes.filter((v) => v.userId === userId);
	const has = mine.some((v) => v.optionId === optionId);
	if (!multi) {
		if (has && mine.length === 1) {
			return votes.filter((v) => v.userId !== userId);
		}
		return [...votes.filter((v) => v.userId !== userId), { userId, optionId }];
	}
	if (has) return votes.filter((v) => !(v.userId === userId && v.optionId === optionId));
	return [...votes, { userId, optionId }];
}

function tally(options, votes) {
	return options.map((option) => ({
		...option,
		votes: votes.filter((v) => v.optionId === option.id).length,
	}));
}

function bar(count, total, size = 10) {
	const filled = total > 0 ? Math.round((count / total) * size) : 0;
	return "█".repeat(filled) + "░".repeat(Math.max(0, size - filled));
}

function renderPollText(poll, choices) {
	const total = choices.reduce((sum, c) => sum + (c.votes || 0), 0);
	const lines = [`## Poll`, poll.question];
	if (poll.multi) lines.push("*Pick any that apply.*");
	for (const choice of choices) {
		lines.push(`${bar(choice.votes || 0, total)} **${choice.votes || 0}** ${choice.label}`);
	}
	if (poll.closed) lines.push("\nThis poll is closed.");
	else if (poll.endsAt) {
		const ends = Math.floor(new Date(poll.endsAt).getTime() / 1000);
		lines.push(`\nCloses <t:${ends}:R>`);
	}
	return lines.join("\n");
}

module.exports = { parsePoll, applyVote, tally, bar, renderPollText };
