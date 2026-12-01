const ROW_LABELS = "ABCDEFGHI";

function shuffle(values) {
	const result = [...values];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

function shuffledBands() {
	const bands = shuffle([0, 1, 2]);
	const rows = [];
	for (const band of bands) {
		for (const offset of shuffle([0, 1, 2])) rows.push(band * 3 + offset);
	}
	return rows;
}

function shuffledStacks() {
	const stacks = shuffle([0, 1, 2]);
	const cols = [];
	for (const stack of stacks) {
		for (const offset of shuffle([0, 1, 2])) cols.push(stack * 3 + offset);
	}
	return cols;
}

function generateSolved() {
	const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
	const rows = shuffledBands();
	const cols = shuffledStacks();
	const base = (row, col) => (row * 3 + Math.floor(row / 3) + col) % 9;

	return Array.from({ length: 9 }, (_, row) =>
		Array.from({ length: 9 }, (_, col) => digits[base(rows[row], cols[col])]),
	);
}

function makePuzzle(clues = 36) {
	const solution = generateSolved();
	const puzzle = solution.map((line) => [...line]);
	const targetClues = Math.max(20, Math.min(70, clues));
	const cells = shuffle(Array.from({ length: 81 }, (_, index) => index));
	let removed = 0;

	while (81 - removed > targetClues && cells.length) {
		const index = cells.pop();
		puzzle[Math.floor(index / 9)][index % 9] = null;
		removed++;
	}

	return { puzzle, solution };
}

function parseMove(input) {
	const match = String(input || "").trim().toUpperCase().match(/^([A-I])\s*([1-9])\s*[=:-]?\s*([1-9])$/);
	if (!match) return null;
	return {
		row: ROW_LABELS.indexOf(match[1]),
		col: Number.parseInt(match[2], 10) - 1,
		value: Number.parseInt(match[3], 10),
	};
}

function isValidMove(puzzle, row, col, value) {
	if (!value || value < 1 || value > 9) return false;
	for (let i = 0; i < 9; i++) {
		if (i !== col && puzzle[row][i] === value) return false;
		if (i !== row && puzzle[i][col] === value) return false;
	}

	const startRow = Math.floor(row / 3) * 3;
	const startCol = Math.floor(col / 3) * 3;
	for (let y = startRow; y < startRow + 3; y++) {
		for (let x = startCol; x < startCol + 3; x++) {
			if ((y !== row || x !== col) && puzzle[y][x] === value) return false;
		}
	}
	return true;
}

function isComplete(puzzle) {
	for (let row = 0; row < 9; row++) {
		for (let col = 0; col < 9; col++) {
			if (!puzzle[row][col] || !isValidMove(puzzle, row, col, puzzle[row][col])) return false;
		}
	}
	return true;
}

function countEmpty(puzzle) {
	return puzzle.flat().filter((value) => !value).length;
}

function renderBoard(puzzle) {
	const lines = puzzle.map((line, row) => {
		const cells = line.map((value) => String(value || "·")).join(" ");
		const label = `${ROW_LABELS[row]} `;
		if (row === 0) return `  ${"1 2 3   4 5 6   7 8 9"}\n${label}${cells.slice(0, 5)} | ${cells.slice(6, 11)} | ${cells.slice(12)}`;
		if (row === 3 || row === 6) return `  ------+-------+------\n${label}${cells.slice(0, 5)} | ${cells.slice(6, 11)} | ${cells.slice(12)}`;
		return `${label}${cells.slice(0, 5)} | ${cells.slice(6, 11)} | ${cells.slice(12)}`;
	});
	return lines.join("\n");
}

module.exports = {
	countEmpty,
	generateSolved,
	isComplete,
	isValidMove,
	makePuzzle,
	parseMove,
	renderBoard,
};
