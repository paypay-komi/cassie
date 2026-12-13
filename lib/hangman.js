const { WORDS } = require("./words");

const MAX_MISSES = 6;
const POOL = WORDS.map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{4,10}$/.test(w));

function randomWord(random = Math.random) {
	if (!POOL.length) return "bunny";
	return POOL[Math.floor(random() * POOL.length)];
}

function newGame(word) {
	return {
		word: String(word || "").toLowerCase(),
		guessed: [],
		misses: 0,
		status: "playing",
	};
}

function mask(state) {
	return [...state.word]
		.map((ch) => (/[a-z]/.test(ch) ? (state.guessed.includes(ch) ? ch : "＿") : ch))
		.join(" ");
}

function guess(state, letter) {
	const ch = String(letter || "").toLowerCase();
	if (state.status !== "playing") return { ...state, error: "over", hit: false };
	if (!/^[a-z]$/.test(ch)) return { ...state, error: "letter", hit: false };
	if (state.guessed.includes(ch)) return { ...state, error: "repeat", hit: false };
	const guessed = [...state.guessed, ch];
	const hit = state.word.includes(ch);
	const misses = state.misses + (hit ? 0 : 1);
	const won = [...state.word].filter((c) => /[a-z]/.test(c)).every((c) => guessed.includes(c));
	const status = won ? "won" : misses >= MAX_MISSES ? "lost" : "playing";
	return { word: state.word, guessed, misses, status, error: null, hit };
}

function render(state) {
	const lines = [
		`\`${mask(state)}\``,
		`Misses: ${state.misses}/${MAX_MISSES}`,
		state.guessed.length ? `Tried: ${state.guessed.join(" ")}` : "No guesses yet.",
	];
	if (state.status === "won") lines.push(`You got it: **${state.word}**`);
	if (state.status === "lost") lines.push(`The word was **${state.word}**.`);
	return lines.join("\n");
}

module.exports = { MAX_MISSES, POOL, randomWord, newGame, mask, guess, render };
