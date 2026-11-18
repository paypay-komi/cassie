const {
	COLORS,
	code,
	embed,
} = require("../../../lib/games/gameKit");
const { Chess } = require("chess.js");

const PIECES = {
	w: { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", k: "♔" },
	b: { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" },
};
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function renderChessBoard(game) {
	const rows = game.board();
	const lines = ["  a b c d e f g h"];
	rows.forEach((row, index) => {
		const rank = 8 - index;
		const cells = row.map((piece) => (piece ? PIECES[piece.color][piece.type] : "·"));
		lines.push(`${rank} ${cells.join(" ")} ${rank}`);
	});
	lines.push("  a b c d e f g h");
	return lines.join("\n");
}

function materialBalance(game, perspective) {
	let score = 0;
	for (const row of game.board()) {
		for (const piece of row) {
			if (!piece) continue;
			const value = VALUES[piece.type] || 0;
			score += piece.color === perspective ? value : -value;
		}
	}
	return score;
}

function chooseAiMove(game) {
	const moves = game.moves({ verbose: true });
	if (!moves.length) return null;

	let bestScore = -Infinity;
	let choices = [];

	for (const move of moves) {
		const afterAi = new Chess(game.fen());
		afterAi.move({ from: move.from, to: move.to, promotion: move.promotion });

		let score;
		if (afterAi.isCheckmate()) {
			score = 1000;
		} else if (afterAi.isGameOver()) {
			score = 0;
		} else {
			const replies = afterAi.moves({ verbose: true });
			score = Infinity;
			for (const reply of replies) {
				const afterReply = new Chess(afterAi.fen());
				afterReply.move({ from: reply.from, to: reply.to, promotion: reply.promotion });
				let candidate = materialBalance(afterReply, "b");
				if (afterReply.isCheckmate()) candidate -= 1000;
				score = Math.min(score, candidate);
			}
			if (!replies.length) score = materialBalance(afterAi, "b");
		}

		score += Math.random() * 0.05;
		if (score > bestScore) {
			bestScore = score;
			choices = [move];
		} else if (Math.abs(score - bestScore) < 0.001) {
			choices.push(move);
		}
	}

	return choices[Math.floor(Math.random() * choices.length)];
}

function parseMoveInput(input) {
	const compact = input.replace(/\s+/g, "");
	const match = compact.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/i);
	if (match) {
		return {
			from: match[1].toLowerCase(),
			to: match[2].toLowerCase(),
			promotion: (match[3] || "q").toLowerCase(),
		};
	}
	return input;
}

module.exports = {
	commandId: "d8055a86-f2fb-46c8-a5c8-0df282ba52f9",
	name: "chess",
	description: "Play chess against another user or the bot.",
	args: require("../../../lib/argsBuilder").ArgsBuilder.create()
		.user("opponent", { description: "User to play against; omit to play the bot" }),
	category: {
		name: "Games",
		emoji: "🎮",
		description: "Interactive games to play.",
		order: 35,
	},
	guildUse: true,
	requiredBotPermissions: ["SendMessages", "ReadMessageHistory", "EmbedLinks"],
	async execute(message) {
		const opponent = message.mentions.users.first();
		if (opponent?.id === message.author.id) {
			return message.reply("You cannot play against yourself.");
		}
		if (opponent?.bot) {
			return message.reply("Pick a human opponent, or omit the mention to play the bot.");
		}

		const ai = !opponent;
		const game = new Chess();
		const white = message.author;
		const black = opponent || { id: "ai", username: "Bot", toString: () => "Bot" };
		let status = "";
		let lastMove = "None";
		let timedOut = false;

		function nameFor(color) {
			return color === "w" ? white.toString() : black.toString();
		}

		function playerForTurn() {
			return game.turn() === "w" ? white : black;
		}

		function resultText() {
			if (game.isCheckmate()) {
				const winner = game.turn() === "w" ? black : white;
				return `Checkmate! ${winner.toString()} wins.`;
			}
			if (game.isStalemate()) return "Stalemate. The game is a draw.";
			if (game.isThreefoldRepetition?.()) return "Draw by threefold repetition.";
			if (game.isInsufficientMaterial?.()) return "Draw by insufficient material.";
			if (game.isDraw()) return "The game is a draw.";
			return null;
		}

		function defaultStatus() {
			const finished = resultText();
			if (finished) return finished;
			return `${nameFor(game.turn())} to move${game.inCheck() ? " — check!" : ""}.`;
		}

		function makeEmbed(override = "") {
			const finished = game.isGameOver();
			const history = game.history();
			return embed(
				"Chess",
				`${override || defaultStatus()}\n${code(renderChessBoard(game), "text")}`,
				finished ? (game.isCheckmate() ? COLORS.success : COLORS.neutral) : COLORS.primary,
			).addFields(
				{ name: "White", value: white.toString(), inline: true },
				{ name: "Black", value: black.toString(), inline: true },
				{ name: "Turn", value: game.turn() === "w" ? "White" : "Black", inline: true },
				{ name: "Moves", value: history.length ? code(history.slice(-10).join(" "), "text") : "None yet" },
				{ name: "Mode", value: ai ? "You vs Bot" : "User vs User", inline: true },
				{ name: "Last Move", value: lastMove, inline: true },
			);
		}

		const gameMessage = await message.reply({ embeds: [makeEmbed()] });

		while (!game.isGameOver()) {
			if (ai && game.turn() === "b") {
				await gameMessage.edit({ embeds: [makeEmbed("Bot is thinking...")] }).catch(() => {});
				await wait(600);
				const move = chooseAiMove(game);
				if (!move) break;
				const result = game.move({ from: move.from, to: move.to, promotion: move.promotion });
				lastMove = result.san;
				status = "";
				await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
				continue;
			}

			const current = playerForTurn();
			await gameMessage.edit({ embeds: [makeEmbed(status)] }).catch(() => {});
			if (status) status = "";

			const collected = await message.channel
				.awaitMessages({
					filter: (msg) => msg.author.id === current.id && !msg.author.bot,
					max: 1,
					time: 180000,
					errors: ["time"],
				})
				.catch(() => null);

			if (!collected || !collected.size) {
				timedOut = true;
				break;
			}

			const content = collected.first().content.trim();
			const lower = content.toLowerCase();
			if (["end", "resign", "quit", "stop"].includes(lower)) {
				const winner = current.id === white.id ? black : white;
				await gameMessage
					.edit({ embeds: [makeEmbed(`${current.toString()} resigned. ${winner.toString()} wins.`)] })
					.catch(() => {});
				return;
			}
			if (lower === "moves") {
				status = `Legal moves: ${game.moves().join(", ")}`;
				continue;
			}

			try {
				const result = game.move(parseMoveInput(content));
				lastMove = result.san;
			} catch {
				status = "Invalid move. Use coordinate notation like `e2 e4`, SAN like `Nf3`, `moves`, or `resign`.";
			}
		}

		if (timedOut) {
			await gameMessage
				.edit({ embeds: [makeEmbed(`Timed out waiting for ${playerForTurn().toString()}.`)] })
				.catch(() => {});
			return;
		}

		await gameMessage.edit({ embeds: [makeEmbed()] }).catch(() => {});
	},
};
