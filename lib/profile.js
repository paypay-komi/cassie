const REP_COOLDOWN_MS = 20 * 60 * 60 * 1000;
const BIO_MAX = 160;

const { clampText, neuterPings } = require("./publicText");

function cleanBio(raw) {
	const text = neuterPings(clampText(raw, BIO_MAX));
	return text;
}

function repReady(lastAt, now = Date.now(), cooldownMs = REP_COOLDOWN_MS) {
	if (!lastAt) return { ok: true };
	const next = new Date(lastAt).getTime() + cooldownMs;
	if (now >= next) return { ok: true };
	return { ok: false, next: new Date(next) };
}

function renderProfile({ username, bio, reputation, levelLine, balanceLine, companionLine, achievementLine }) {
	const lines = [`## ${username}`];
	lines.push(bio ? `*${bio}*` : "*No bio yet. Set one with `profile bio`.*");
	lines.push(`**Reputation:** ${reputation || 0}`);
	if (levelLine) lines.push(levelLine);
	if (balanceLine) lines.push(balanceLine);
	if (companionLine) lines.push(companionLine);
	if (achievementLine) lines.push(achievementLine);
	return lines.join("\n");
}

module.exports = {
	REP_COOLDOWN_MS,
	BIO_MAX,
	cleanBio,
	repReady,
	renderProfile,
};
