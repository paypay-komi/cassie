const ROW_LABELS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function createGame(width = 9, height = 9, mineCount = 10) {
	const total = width * height;
	const mines = Math.max(1, Math.min(Number(mineCount) || 10, total - 1));
	const board = Array.from({ length: height }, (_, y) =>
		Array.from({ length: width }, (_, x) => ({
			x,
			y,
			mine: false,
			adjacent: 0,
			revealed: false,
			flagged: false,
		})),
	);

	let placed = 0;
	while (placed < mines) {
		const x = Math.floor(Math.random() * width);
		const y = Math.floor(Math.random() * height);
		const cell = board[y][x];
		if (cell.mine) continue;
		cell.mine = true;
		placed++;
	}

	for (const line of board) {
		for (const cell of line) {
			if (cell.mine) continue;
			cell.adjacent = neighbors(board, cell.x, cell.y).filter((neighbor) => neighbor.mine).length;
		}
	}

	return { width, height, mineCount: mines, board, firstReveal: true, over: false, won: false };
}

function neighbors(board, x, y) {
	const result = [];
	for (let dy = -1; dy <= 1; dy++) {
		for (let dx = -1; dx <= 1; dx++) {
			if (!dx && !dy) continue;
			const cell = board[y + dy]?.[x + dx];
			if (cell) result.push(cell);
		}
	}
	return result;
}

function moveMine(game, from) {
	const candidates = game.board.flat().filter((cell) => !cell.mine && cell !== from);
	if (!candidates.length) return;
	from.mine = false;
	const replacement = candidates[Math.floor(Math.random() * candidates.length)];
	replacement.mine = true;

	for (const line of game.board) {
		for (const cell of line) {
			cell.adjacent = cell.mine ? 0 : neighbors(game.board, cell.x, cell.y).filter((neighbor) => neighbor.mine).length;
		}
	}
}

function reveal(game, x, y) {
	const cell = game.board[y]?.[x];
	if (!cell || game.over || cell.revealed || cell.flagged) return { changed: false };

	if (game.firstReveal && cell.mine) moveMine(game, cell);
	game.firstReveal = false;

	const queue = [cell];
	while (queue.length) {
		const current = queue.shift();
		if (current.revealed || current.flagged) continue;
		current.revealed = true;
		if (current.mine) {
			game.over = true;
			return { changed: true, hitMine: true };
		}
		if (current.adjacent === 0) {
			for (const neighbor of neighbors(game.board, current.x, current.y)) {
				if (!neighbor.revealed && !neighbor.flagged && !neighbor.mine) queue.push(neighbor);
			}
		}
	}

	game.won = game.board.every((line) => line.every((cell) => cell.mine || cell.revealed));
	if (game.won) game.over = true;
	return { changed: true, hitMine: false };
}

function toggleFlag(game, x, y) {
	const cell = game.board[y]?.[x];
	if (!cell || game.over || cell.revealed) return false;
	cell.flagged = !cell.flagged;
	return true;
}

function renderBoard(game, revealAll = false) {
	const gutter = String(game.height).length;
	const header = " ".repeat(gutter + 1) + Array.from({ length: game.width }, (_, i) => String(i + 1).padStart(2, " ")).join("");
	const lines = game.board.map((line, y) => {
		const cells = line.map((cell) => {
			if (revealAll && cell.mine) return " *";
			if (cell.flagged) return " F";
			if (!cell.revealed) return " #";
			if (cell.mine) return " *";
			return cell.adjacent ? ` ${cell.adjacent}` : " ·";
		}).join("");
		return `${ROW_LABELS[y].padStart(gutter, " ")} ${cells}`;
	});
	return [header, ...lines].join("\n");
}

function parseSquare(input, game) {
	const match = String(input || "").trim().toUpperCase().match(/^([A-Z])\s*([0-9]{1,2})$/);
	if (!match) return null;
	const y = ROW_LABELS.indexOf(match[1]);
	const x = Number.parseInt(match[2], 10) - 1;
	if (y < 0 || y >= game.height || x < 0 || x >= game.width) return null;
	return { x, y };
}

module.exports = {
	createGame,
	neighbors,
	parseSquare,
	renderBoard,
	reveal,
	toggleFlag,
};
