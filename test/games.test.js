const test = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { Chess } = require("chess.js");

const { renderChessBoard } = require("../lib/games/chessBoard");
const twenty48 = require("../lib/games/twenty48");
const maze = require("../lib/games/maze");
const minesweeper = require("../lib/games/minesweeper");
const mastermind = require("../lib/games/mastermind");
const sudoku = require("../lib/games/sudoku");
const wordsearch = require("../lib/games/wordsearch");
const tetris = require("../lib/games/tetris");
const snake = require("../lib/games/snake");
const uno = require("../lib/games/uno");

test("2048 merges and moves in every direction", () => {
	const board = [
		[2, 2, 0, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0],
	];
	const left = twenty48.move(board, "left");
	assert.deepEqual(left.board[0], [4, 0, 0, 0]);
	assert.equal(left.gained, 4);
	assert.equal(left.moved, true);
	assert.deepEqual(board[0], [2, 2, 0, 0]);

	const right = twenty48.move([[0, 0, 2, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], "right");
	assert.deepEqual(right.board[0], [0, 0, 0, 4]);

	const up = twenty48.move([[2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], "up");
	assert.deepEqual(up.board.map((row) => row[0]), [4, 0, 0, 0]);

	const down = twenty48.move([[2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], "down");
	assert.deepEqual(down.board.map((row) => row[0]), [0, 0, 0, 4]);
});

test("2048 detects game over and scores the highest tile", () => {
	const stuck = [
		[2, 4, 2, 4],
		[4, 2, 4, 2],
		[2, 4, 2, 4],
		[4, 2, 4, 2],
	];
	assert.equal(twenty48.canMove(stuck), false);
	assert.equal(twenty48.highestTile(stuck), 4);
	assert.equal(twenty48.hasWon([[2048, 0, 0, 0]]), true);
});

test("maze generation creates a walkable exit", () => {
	const game = maze.generateMaze(21, 15);
	assert.equal(game.grid.length, 15);
	assert.equal(game.grid[0].length, 21);
	assert.equal(maze.canMove(game, ...game.end), true);
	assert.equal(maze.solved(game, game.end), true);
	assert.equal(maze.solved(game, game.start), false);
});

test("minesweeper parses squares and protects the first reveal", () => {
	const game = minesweeper.createGame(9, 9, 10);
	assert.deepEqual(minesweeper.parseSquare("A5", game), { x: 4, y: 0 });
	assert.deepEqual(minesweeper.parseSquare("I9", game), { x: 8, y: 8 });
	assert.equal(minesweeper.parseSquare("Z1", game), null);

	assert.equal(minesweeper.toggleFlag(game, 8, 8), true);
	const result = minesweeper.reveal(game, 0, 0);
	assert.equal(result.hitMine, false);
	assert.equal(game.board[0][0].revealed, true);
	assert.equal(game.board[8][8].flagged, true);
	assert.equal(minesweeper.toggleFlag(game, 8, 8), true);
	assert.equal(game.board[8][8].flagged, false);
});

test("mastermind scores exact and partial matches", () => {
	assert.deepEqual(mastermind.feedback(["R", "R", "G", "B"], ["R", "G", "R", "B"]), {
		exact: 2,
		partial: 2,
	});
	assert.deepEqual(mastermind.feedback(["R", "G", "B", "Y"], ["R", "G", "B", "Y"]), {
		exact: 4,
		partial: 0,
	});
	assert.deepEqual(mastermind.parseGuess("RGBY"), ["R", "G", "B", "Y"]);
	assert.deepEqual(mastermind.parseGuess("red green blue yellow"), ["R", "G", "B", "Y"]);
	assert.equal(mastermind.parseGuess("RGB"), null);
});

test("sudoku generates valid boards and parses moves", () => {
	const solved = sudoku.generateSolved();
	for (const row of solved) {
		assert.deepEqual([...row].sort(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	}
	for (let col = 0; col < 9; col++) {
		assert.deepEqual(solved.map((row) => row[col]).sort(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	}
	assert.equal(sudoku.isComplete(solved), true);

	const game = sudoku.makePuzzle(36);
	assert.equal(sudoku.countEmpty(game.puzzle), 45);
	assert.equal(sudoku.isComplete(game.solution), true);
	assert.deepEqual(sudoku.parseMove("A1 5"), { row: 0, col: 0, value: 5 });
	assert.deepEqual(sudoku.parseMove("A1=5"), { row: 0, col: 0, value: 5 });
	assert.deepEqual(sudoku.parseMove("A15"), { row: 0, col: 0, value: 5 });
	assert.equal(sudoku.parseMove("Z1 5"), null);
});

test("word search places every listed word", () => {
	const game = wordsearch.generateGrid(["APPLE", "BANANA", "CHERRY", "DOG"], 12);
	assert.deepEqual(game.words.sort(), ["APPLE", "BANANA", "CHERRY", "DOG"]);
	for (const word of game.words) {
		const placement = game.placements[word];
		const letters = [];
		for (let i = 0; i < word.length; i++) {
			letters.push(game.grid[placement.row + placement.dy * i][placement.col + placement.dx * i]);
		}
		assert.equal(letters.join(""), word);
	}
});

test("tetris clears full lines and updates the score", () => {
	const game = tetris.createGame();
	game.board[19] = Array(10).fill("T");
	const cleared = tetris.clearLines(game);
	assert.equal(cleared, 1);
	assert.equal(game.lines, 1);
	assert.equal(game.score, 100);
	assert.equal(game.board[19].every((cell) => cell === 0), true);
});

test("tetris emoji render uses the classic emoji board", () => {
	const game = tetris.createGame();
	const board = tetris.renderEmoji(game);
	const lines = board.split("\n");
	assert.equal(lines.length, 20);
	assert.equal(lines[0].includes("\u2B1B") || lines[0].includes("\u2B1C"), true);
	assert.match(board, /\u{1F7E6}|\u{1F7E8}|\u{1F7E9}|\u{1F7E5}|\u{1F7EA}|\u{1F7EB}|\u{1F7E7}/u);
});

test("snake eats food and grows", () => {
	const game = snake.createSnake(10, 10);
	game.food = [game.snake[0][0] + 1, game.snake[0][1]];
	const result = snake.step(game);
	assert.equal(result.ate, true);
	assert.equal(game.score, 1);
	assert.equal(game.snake.length, 4);
});

test("uno deals a full game and plays a card", () => {
	assert.equal(uno.createDeck().length, 108);

	const game = uno.createGame(["a", "b"]);
	assert.deepEqual(game.players.map((player) => player.hand.length), [7, 7]);
	assert.notEqual(uno.topCard(game).color, "W");

	game.players[0].hand = [{ id: "test-card", color: "R", value: "5" }];
	game.discard = [{ id: "top-card", color: "R", value: "3" }];
	game.currentColor = "R";
	const result = uno.playCard(game, 0, "test-card");
	assert.equal(result.ok, true);
	assert.equal(result.winner, "a");
	assert.equal(game.currentColor, "R");
});

test("game command modules load with stable metadata", () => {
	const names = [
		"2048",
		"clicker",
		"simonsays",
		"snake",
		"maze",
		"minesweeper",
		"mastermind",
		"sudoku",
		"wordsearch",
		"tetris",
		"chess",
		"uno",
	];
	for (const name of names) {
		const command = require(`../commands/text/games/${name}`);
		assert.equal(command.name, name);
		assert.match(command.commandId, /^[0-9a-f-]{36}$/i);
		assert.equal(typeof command.execute, "function");
	}
});

test("maze renders the legacy box style and solution path", () => {
	const game = {
		grid: [
			"#####",
			"#   #",
			"# # #",
			"#   #",
			"#####",
		].map((line) => [...line]),
		start: [1, 1],
		end: [3, 3],
	};

	const rendered = maze.renderMaze(game, [1, 1]);
	assert.equal(rendered.split("\n").length, 5);
	assert.match(rendered, /\*/);
	assert.doesNotMatch(rendered, /#/);
	assert.match(rendered, /[┏┓┗┛━┃]/);

	const path = maze.findPath(game, [1, 1], [3, 3]);
	assert.ok(path instanceof Set);
	const solvedView = maze.renderMaze(game, [1, 1], path);
	assert.match(solvedView, /\./);
});

test("chess renders a png board with the classic numbered layout", async () => {
	const png = await renderChessBoard(new Chess(), 400);
	assert.ok(Buffer.isBuffer(png));
	assert.equal(png.subarray(1, 4).toString(), "PNG");
	const meta = await sharp(png).metadata();
	assert.equal(meta.width, 420);
	assert.equal(meta.height, 420);
});
