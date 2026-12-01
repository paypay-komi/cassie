const COLORS = [
	{ key: "R", name: "Red", emoji: "🔴" },
	{ key: "G", name: "Green", emoji: "🟢" },
	{ key: "B", name: "Blue", emoji: "🔵" },
	{ key: "Y", name: "Yellow", emoji: "🟡" },
	{ key: "P", name: "Purple", emoji: "🟣" },
	{ key: "O", name: "Orange", emoji: "🟠" },
];

function createCode(length = 4) {
	return Array.from({ length }, () => COLORS[Math.floor(Math.random() * COLORS.length)].key);
}

function feedback(code, guess) {
	const remaining = [...code];
	let exact = 0;
	let partial = 0;

	for (let i = 0; i < guess.length; i++) {
		if (guess[i] === remaining[i]) {
			exact++;
			remaining[i] = null;
		}
	}

	for (let i = 0; i < guess.length; i++) {
		if (guess[i] === code[i]) continue;
		const index = remaining.indexOf(guess[i]);
		if (index !== -1) {
			partial++;
			remaining[index] = null;
		}
	}

	return { exact, partial };
}

function parseGuess(input, length = 4) {
	const raw = String(input || "").trim();
	if (!raw) return null;

	const words = raw.split(/[\s,]+/).filter(Boolean);
	const tokens = words.length > 1
		? words
		: raw.toUpperCase().replace(/[^RGBYPO]/g, "").split("");

	if (tokens.length !== length) return null;

	const guesses = [];
	for (const token of tokens) {
		const normalized = token.toUpperCase();
		const color = COLORS.find((entry) =>
			entry.key === normalized || entry.name.toUpperCase() === normalized,
		);
		if (!color) return null;
		guesses.push(color.key);
	}
	return guesses;
}

function renderCode(code) {
	return code.map((key) => COLORS.find((color) => color.key === key)?.emoji || "⬜").join(" ");
}

function renderGuess(code, result) {
	return `${renderCode(code)}  —  ${result.exact} exact, ${result.partial} close`;
}

module.exports = {
	COLORS,
	createCode,
	feedback,
	parseGuess,
	renderCode,
	renderGuess,
};
