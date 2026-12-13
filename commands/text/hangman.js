const hangman = require("../../lib/hangman");
const games = require("../../lib/hangmanGames");
const { say, ERR } = require("../../lib/v2Panel");

module.exports = {
	commandId: "496f74bd-80fa-4f05-848a-155e70a68286",
	name: "hangman",
	description: "Play hangman with a word from the local word list.",
	slash: false,
	category: {
		name: "Fun",
		emoji: "🎉",
		description: "Fun commands, actions, and entertainment.",
		order: 40,
	},
	async execute(message, args) {
		const existing = games.getGame(message.channelId);
		const letter = (args[0] || "").toLowerCase() === "guess" ? args[1] : args[0];
		if (!letter) {
			if (existing && existing.status === "playing" && existing.userId === message.author.id) {
				return message.reply(say(hangman.render(existing)));
			}
			const state = hangman.newGame(hangman.randomWord());
			games.setGame(message.channelId, { ...state, userId: message.author.id });
			return message.reply(say(`## Hangman\n${hangman.render(state)}\nGuess with \`hangman <letter>\`.`));
		}
		if (!existing || existing.status !== "playing") {
			return message.reply(say("Start a game with `hangman`.", ERR));
		}
		if (existing.userId !== message.author.id) {
			return message.reply(say("Someone else's game is open in this channel.", ERR));
		}
		const next = hangman.guess(existing, letter);
		if (next.error === "letter") return message.reply(say("Guess one letter.", ERR));
		if (next.error === "repeat") return message.reply(say(`You already tried **${letter.toLowerCase()}**.`, ERR));
		const stored = { ...next, userId: message.author.id };
		if (stored.status === "playing") games.setGame(message.channelId, stored);
		else games.clearGame(message.channelId);
		return message.reply(say(hangman.render(stored)));
	},
};
