const COLS = 10;
const ROWS = 20;
const TYPES = ["I", "O", "T", "S", "Z", "J", "L"];
const SHAPES = {
	I: [[1, 1, 1, 1]],
	O: [[1, 1], [1, 1]],
	T: [[0, 1, 0], [1, 1, 1]],
	S: [[0, 1, 1], [1, 1, 0]],
	Z: [[1, 1, 0], [0, 1, 1]],
	J: [[1, 0, 0], [1, 1, 1]],
	L: [[0, 0, 1], [1, 1, 1]],
};

function emptyBoard() {
	return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
}

function rotateShape(shape) {
	return shape[0].map((_, index) => shape.map((row) => row[index]).reverse());
}

function randomType() {
	return TYPES[Math.floor(Math.random() * TYPES.length)];
}

function createPiece(type = randomType()) {
	const shape = SHAPES[type].map((row) => [...row]);
	return {
		type,
		shape,
		x: Math.floor((COLS - shape[0].length) / 2),
		y: 0,
	};
}

function createGame() {
	const game = {
		board: emptyBoard(),
		piece: null,
		next: randomType(),
		score: 0,
		lines: 0,
		level: 1,
		over: false,
	};
	spawn(game);
	return game;
}

function collides(board, shape, x, y) {
	for (let row = 0; row < shape.length; row++) {
		for (let col = 0; col < shape[row].length; col++) {
			if (!shape[row][col]) continue;
			const boardX = x + col;
			const boardY = y + row;
			if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
			if (boardY >= 0 && board[boardY][boardX]) return true;
		}
	}
	return false;
}

function spawn(game) {
	const piece = createPiece(game.next);
	game.next = randomType();
	piece.y = 0;
	piece.x = Math.floor((COLS - piece.shape[0].length) / 2);
	game.piece = piece;
	if (collides(game.board, piece.shape, piece.x, piece.y)) {
		game.over = true;
	}
}

function mergePiece(game) {
	const piece = game.piece;
	for (let row = 0; row < piece.shape.length; row++) {
		for (let col = 0; col < piece.shape[row].length; col++) {
			if (!piece.shape[row][col]) continue;
			const y = piece.y + row;
			const x = piece.x + col;
			if (y >= 0 && y < ROWS && x >= 0 && x < COLS) game.board[y][x] = piece.type;
		}
	}
}

function clearLines(game) {
	let cleared = 0;
	for (let y = ROWS - 1; y >= 0; y--) {
		if (game.board[y].every(Boolean)) {
			game.board.splice(y, 1);
			game.board.unshift(Array(COLS).fill(0));
			cleared++;
			y++;
		}
	}

	if (cleared) {
		game.lines += cleared;
		game.level = Math.floor(game.lines / 10) + 1;
		game.score += [0, 100, 300, 500, 800][cleared] * game.level;
	}
	return cleared;
}

function move(game, dx) {
	if (game.over || !game.piece) return false;
	if (collides(game.board, game.piece.shape, game.piece.x + dx, game.piece.y)) return false;
	game.piece.x += dx;
	return true;
}

function rotate(game) {
	if (game.over || !game.piece) return false;
	const shape = rotateShape(game.piece.shape);
	if (collides(game.board, shape, game.piece.x, game.piece.y)) return false;
	game.piece.shape = shape;
	return true;
}

function step(game) {
	if (game.over || !game.piece) return { locked: false, cleared: 0 };
	if (!collides(game.board, game.piece.shape, game.piece.x, game.piece.y + 1)) {
		game.piece.y++;
		return { locked: false, cleared: 0 };
	}

	mergePiece(game);
	const cleared = clearLines(game);
	spawn(game);
	return { locked: true, cleared };
}

function hardDrop(game) {
	if (game.over || !game.piece) return { locked: false, cleared: 0, dropped: 0 };
	let dropped = 0;
	while (!collides(game.board, game.piece.shape, game.piece.x, game.piece.y + 1)) {
		game.piece.y++;
		dropped++;
	}
	game.score += dropped;
	return { ...step(game), dropped };
}

const PIECE_EMOJI = {
	I: "\u{1F7E6}",
	O: "\u{1F7E8}",
	J: "\u{1F7E9}",
	L: "\u{1F7E5}",
	S: "\u{1F7EA}",
	Z: "\u{1F7EB}",
	T: "\u{1F7E7}",
};
const EMPTY_EMOJI = "\u2B1B";
const GHOST_EMOJI = "\u2B1C";

function renderEmoji(game) {
	const grid = game.board.map((line) =>
		line.map((cell) => (cell ? PIECE_EMOJI[cell] || EMPTY_EMOJI : EMPTY_EMOJI)),
	);
	if (game.piece) {
		let ghostY = game.piece.y;
		while (
			!collides(game.board, game.piece.shape, game.piece.x, ghostY + 1)
		) {
			ghostY++;
		}
		for (let row = 0; row < game.piece.shape.length; row++) {
			for (let col = 0; col < game.piece.shape[row].length; col++) {
				if (!game.piece.shape[row][col]) continue;
				const y = ghostY + row;
				const x = game.piece.x + col;
				if (y >= 0 && y < ROWS && x >= 0 && x < COLS && grid[y][x] === EMPTY_EMOJI) {
					grid[y][x] = GHOST_EMOJI;
				}
			}
		}
		for (let row = 0; row < game.piece.shape.length; row++) {
			for (let col = 0; col < game.piece.shape[row].length; col++) {
				if (!game.piece.shape[row][col]) continue;
				const y = game.piece.y + row;
				const x = game.piece.x + col;
				if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
					grid[y][x] = PIECE_EMOJI[game.piece.type] || GHOST_EMOJI;
				}
			}
		}
	}
	return grid.map((line) => line.join("")).join("\n");
}

function render(game) {
	const grid = game.board.map((line) => line.map((cell) => (cell ? "█" : "·")));
	if (game.piece) {
		for (let row = 0; row < game.piece.shape.length; row++) {
			for (let col = 0; col < game.piece.shape[row].length; col++) {
				if (!game.piece.shape[row][col]) continue;
				const y = game.piece.y + row;
				const x = game.piece.x + col;
				if (y >= 0 && y < ROWS && x >= 0 && x < COLS) grid[y][x] = "█";
			}
		}
	}
	return grid.map((line) => line.join("")).join("\n");
}

module.exports = {
	COLS,
	ROWS,
	SHAPES,
	TYPES,
	clearLines,
	collides,
	createGame,
	createPiece,
	hardDrop,
	move,
	render,
	renderEmoji,
	rotate,
	rotateShape,
	step,
};
