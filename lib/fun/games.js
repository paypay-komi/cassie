const WORDS = [
	"carrot",
	"burrow",
	"binky",
	"whisker",
	"clover",
	"lettuce",
	"meadow",
	"serverstash",
	"hopper",
	"garden",
	"rabbit",
	"puzzle",
	"banana",
	"orange",
	"button",
	"candle",
	"planet",
	"castle",
	"muffin",
	"pickle",
];

const sessions = new Map();

function sessionKey(channelId, kind) {
	return `${kind}:${channelId}`;
}

function resetSessions() {
	sessions.clear();
}

function getSession(channelId, kind) {
	return sessions.get(sessionKey(channelId, kind)) || null;
}

function saveSession(channelId, kind, state) {
	sessions.set(sessionKey(channelId, kind), state);
	return state;
}

function newHangman(rng = Math.random, word) {
	const chosen = (word || WORDS[Math.floor(rng() * WORDS.length)]).toLowerCase();
	return {
		word: chosen,
		guessed: [],
		wrong: 0,
		maxWrong: 6,
		done: false,
		won: false,
	};
}

function startHangman(channelId, rng = Math.random) {
	const current = getSession(channelId, "hangman");
	if (current && !current.done) {
		return { error: "active", state: current, message: hangmanBoard(current) };
	}
	const state = newHangman(rng);
	saveSession(channelId, "hangman", state);
	return { state, message: hangmanBoard(state) };
}

function maskWord(state) {
	return [...state.word]
		.map((char) => (state.guessed.includes(char) ? char : "＿"))
		.join(" ");
}

function hangmanBoard(state) {
	const lives = state.maxWrong - state.wrong;
	const letters = state.guessed.length ? state.guessed.join(" ") : "none yet";
	let tail = `Lives left: ${lives}. Letters sniffed: ${letters}.`;
	if (state.won) tail = `The word hopped into view: **${state.word}**.`;
	else if (state.done) tail = `The burrow ran out of lives. The word was **${state.word}**.`;
	else tail += "\nHop a letter with `c.hangman e`.";
	return `🐰 **Hangman**\n\`${maskWord(state)}\`\n${tail}`;
}

function guessLetter(state, raw) {
	if (!state) return { error: "none", message: "No hangman is hopping here. Start with `c.hangman`." };
	if (state.done) {
		return { error: "done", state, message: "That round already ended. Start a fresh one with `c.hangman`." };
	}
	const letter = String(raw || "").toLowerCase().trim();
	if (!/^[a-z]$/.test(letter)) {
		return { error: "letter", state, message: "Send one letter, like `c.hangman e`." };
	}
	if (state.guessed.includes(letter)) {
		return { error: "repeat", state, message: `**${letter}** was already sniffed. Try a new letter.` };
	}
	const guessed = [...state.guessed, letter];
	const hit = state.word.includes(letter);
	const wrong = hit ? state.wrong : state.wrong + 1;
	const won = [...state.word].every((char) => guessed.includes(char));
	const lost = !won && wrong >= state.maxWrong;
	const next = { ...state, guessed, wrong, won, done: won || lost };
	return { state: next, hit, message: hangmanBoard(next) };
}

function playHangman(channelId, raw) {
	const state = getSession(channelId, "hangman");
	const result = guessLetter(state, raw);
	if (result.state) saveSession(channelId, "hangman", result.state);
	return result;
}

function newGuess(rng = Math.random, options = {}) {
	const min = options.min ?? 1;
	const max = options.max ?? 100;
	const maxAttempts = options.maxAttempts ?? 8;
	const secret = min + Math.floor(rng() * (max - min + 1));
	return { secret, min, max, attempts: 0, maxAttempts, done: false, won: false };
}

function startGuess(channelId, rng = Math.random) {
	const current = getSession(channelId, "guess");
	if (current && !current.done) {
		return {
			error: "active",
			state: current,
			message: guessBoard(current, "A number is already hiding. Hop a guess with `c.guessnumber 42`."),
		};
	}
	const state = newGuess(rng);
	saveSession(channelId, "guess", state);
	return {
		state,
		message: `🐰 I buried a number between **${state.min}** and **${state.max}**. You get ${state.maxAttempts} hops. Try \`c.guessnumber 42\`.`,
	};
}

function guessBoard(state, line) {
	return `🐰 **Guess the number**\n${line}\nHops used: ${state.attempts}/${state.maxAttempts}. Range: ${state.min}–${state.max}.`;
}

function guessNumber(state, raw) {
	if (!state) {
		return { error: "none", message: "Nothing is buried yet. Start with `c.guessnumber`." };
	}
	if (state.done) {
		return { error: "done", state, message: "That carrot is already found. Start again with `c.guessnumber`." };
	}
	const value = Number(String(raw || "").trim());
	if (!Number.isInteger(value)) {
		return { error: "nan", state, message: "That wasn't a whole number. Try something like `c.guessnumber 42`." };
	}
	if (value < state.min || value > state.max) {
		return {
			error: "range",
			state,
			message: `Stay in the meadow: **${state.min}** to **${state.max}**.`,
		};
	}
	const attempts = state.attempts + 1;
	if (value === state.secret) {
		const next = { ...state, attempts, done: true, won: true };
		return {
			state: next,
			hint: "correct",
			message: `🥕 **${value}**! You dug it up in ${attempts} hop${attempts === 1 ? "" : "s"}.`,
		};
	}
	const hint = value > state.secret ? "high" : "low";
	const lost = attempts >= state.maxAttempts;
	const next = { ...state, attempts, done: lost, won: false };
	const direction = hint === "high"
		? "Too high. That hop overshot the carrot."
		: "Too low. Dig a little deeper.";
	const ending = lost ? ` The number was **${state.secret}**.` : "";
	return { state: next, hint, message: guessBoard(next, `${direction}${ending}`) };
}

function playGuess(channelId, raw) {
	const state = getSession(channelId, "guess");
	const result = guessNumber(state, raw);
	if (result.state) saveSession(channelId, "guess", result.state);
	return result;
}

module.exports = {
	WORDS,
	resetSessions,
	getSession,
	newHangman,
	startHangman,
	guessLetter,
	playHangman,
	maskWord,
	hangmanBoard,
	newGuess,
	startGuess,
	guessNumber,
	playGuess,
};
