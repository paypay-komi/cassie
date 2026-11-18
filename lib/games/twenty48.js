function emptyBoard(size = 4) {
	return Array.from({ length: size }, () => Array(size).fill(0));
}

function cloneBoard(board) {
	return board.map((line) => [...line]);
}

function addRandomTile(board) {
	const empty = [];
	for (let y = 0; y < board.length; y++) {
		for (let x = 0; x < board[y].length; x++) {
			if (board[y][x] === 0) empty.push([y, x]);
		}
	}
	if (!empty.length) return board;

	const [y, x] = empty[Math.floor(Math.random() * empty.length)];
	board[y][x] = Math.random() < 0.9 ? 2 : 4;
	return board;
}

function createBoard(size = 4) {
	return addRandomTile(addRandomTile(emptyBoard(size)));
}

function mergeLine(line) {
	const values = line.filter((value) => value !== 0);
	const merged = [];
	let gained = 0;

	for (let i = 0; i < values.length; i++) {
		if (values[i] === values[i + 1]) {
			const value = values[i] * 2;
			merged.push(value);
			gained += value;
			i++;
		} else {
			merged.push(values[i]);
		}
	}

	while (merged.length < line.length) merged.push(0);
	return { line: merged, gained };
}

function readLine(board, index, direction) {
	if (direction === "left" || direction === "right") {
		const line = [...board[index]];
		return direction === "right" ? line.reverse() : line;
	}
	const line = board.map((rowOfCells) => rowOfCells[index]);
	return direction === "down" ? line.reverse() : line;
}

function writeLine(board, index, direction, line) {
	const ordered = direction === "right" || direction === "down"
		? [...line].reverse()
		: line;

	if (direction === "left" || direction === "right") {
		board[index] = ordered;
		return;
	}

	for (let y = 0; y < board.length; y++) board[y][index] = ordered[y];
}

function move(board, direction) {
	const next = cloneBoard(board);
	let moved = false;
	let gained = 0;

	for (let index = 0; index < next.length; index++) {
		const current = readLine(next, index, direction);
		const result = mergeLine(current);
		if (result.line.some((value, i) => value !== current[i])) moved = true;
		gained += result.gained;
		writeLine(next, index, direction, result.line);
	}

	return { board: next, moved, gained };
}

function canMove(board) {
	for (let y = 0; y < board.length; y++) {
		for (let x = 0; x < board[y].length; x++) {
			if (board[y][x] === 0) return true;
			if (x + 1 < board[y].length && board[y][x] === board[y][x + 1]) return true;
			if (y + 1 < board.length && board[y][x] === board[y + 1][x]) return true;
		}
	}
	return false;
}

function highestTile(board) {
	return Math.max(...board.flat());
}

function renderBoard(board) {
	const cells = board.map((line) =>
		line.map((value) => String(value || "·").padStart(5, " ")).join(" "),
	);
	const border = "─".repeat(cells[0].length);
	return [`┌${border}┐`, ...cells.map((line) => `│${line}│`), `└${border}┘`].join("\n");
}

function hasWon(board) {
	return highestTile(board) >= 2048;
}

module.exports = {
	addRandomTile,
	canMove,
	cloneBoard,
	createBoard,
	emptyBoard,
	hasWon,
	highestTile,
	mergeLine,
	move,
	renderBoard,
};
