/** In-memory trivia rounds. A restart drops an open question, which is fine. */
const rounds = new Map();
const ROUND_MS = 30_000;

function openRound({ id, userId, correctIndex, now = Date.now() }) {
	rounds.set(id, { userId, correctIndex, expires: now + ROUND_MS });
	return rounds.get(id);
}

function takeRound(id, userId, now = Date.now()) {
	const round = rounds.get(id);
	if (!round) return { error: "expired" };
	if (now > round.expires) {
		rounds.delete(id);
		return { error: "expired" };
	}
	if (round.userId !== userId) return { error: "not_yours" };
	rounds.delete(id);
	return { round };
}

function grade(correctIndex, picked) {
	return Number(picked) === Number(correctIndex);
}

module.exports = { ROUND_MS, rounds, openRound, takeRound, grade };
