// A rare, quiet thank-you for Komi (Cassie's developer). No ping, no powers.
// His user id is not in this repo's config, so this stays a rare random line
// instead of a personal gate.

const NOTES = [
	"psst — a clover in the grass says thanks, Komi, for building this burrow.",
	"( \\_/ ) ( •.• ) o(\")(\")  a tiny hop of thanks for Komi",
];

function maybeKomiNote(rng = Math.random) {
	const roll = typeof rng === "function" ? rng() : Number(rng);
	if (!(roll < 0.025)) return "";
	const pick = typeof rng === "function" ? rng() : 0;
	const line = NOTES[Math.floor(Math.abs(pick) * NOTES.length) % NOTES.length] || NOTES[0];
	return `\n-# ${line}`;
}

function sprinkle(text, rng = Math.random) {
	const body = String(text || "");
	if (body.length > 1700) return body;
	const note = maybeKomiNote(rng);
	if (!note || note.includes("<@")) return body;
	return body + note;
}

module.exports = { NOTES, maybeKomiNote, sprinkle };
