const { clampText, neuterPings } = require("./publicText");

function cleanPost(raw, { min = 10, max = 800 } = {}) {
	const text = neuterPings(clampText(raw, max));
	if (text.length < min) return null;
	return text;
}

function nextVote(current, incoming) {
	if (current === incoming) return null;
	return incoming;
}

function counts(votes) {
	let up = 0;
	let down = 0;
	for (const vote of votes) {
		if (vote.value === 1) up += 1;
		else if (vote.value === -1) down += 1;
	}
	return { up, down };
}

function renderSuggestion(row, voteCounts) {
	const status = row.status === "open" ? "Open" : row.status === "accepted" ? "Accepted" : "Denied";
	return [
		`## Suggestion #${row.number}`,
		row.content,
		"",
		`**${voteCounts.up}** up · **${voteCounts.down}** down · ${status}`,
	].join("\n");
}

function renderConfession(number, content) {
	return [`## Confession #${number}`, content, "", "*Posted anonymously.*"].join("\n");
}

module.exports = {
	cleanPost,
	nextVote,
	counts,
	renderSuggestion,
	renderConfession,
};
