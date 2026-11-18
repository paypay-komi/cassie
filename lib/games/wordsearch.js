const DIRECTIONS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1],
];

function normalizeWords(words, size) {
	return [...new Set(
		words
			.map((word) => String(word || "").toUpperCase().replace(/[^A-Z]/g, ""))
			.filter((word) => word.length >= 3 && word.length <= size),
	)];
}

function canPlace(grid, word, row, col, dx, dy) {
	for (let i = 0; i < word.length; i++) {
		const y = row + dy * i;
		const x = col + dx * i;
		if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) return false;
		if (grid[y][x] && grid[y][x] !== word[i]) return false;
	}
	return true;
}

function placeWord(grid, word, row, col, dx, dy) {
	for (let i = 0; i < word.length; i++) {
		grid[row + dy * i][col + dx * i] = word[i];
	}
}

function generateGrid(words, size = 12) {
	const normalized = normalizeWords(words, size);
	const grid = Array.from({ length: size }, () => Array(size).fill(""));
	const placements = {};
	const placedWords = [];

	for (const word of normalized) {
		let placed = false;
		for (let attempt = 0; attempt < 250 && !placed; attempt++) {
			const [dx, dy] = DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)];
			const row = Math.floor(Math.random() * size);
			const col = Math.floor(Math.random() * size);
			if (!canPlace(grid, word, row, col, dx, dy)) continue;
			placeWord(grid, word, row, col, dx, dy);
			placements[word] = { row, col, dx, dy };
			placedWords.push(word);
			placed = true;
		}
	}

	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (!grid[y][x]) grid[y][x] = alphabet[Math.floor(Math.random() * alphabet.length)];
		}
	}

	return { grid, placements, words: placedWords };
}

function renderGrid(grid) {
	return grid.map((line) => line.join(" ")).join("\n");
}

module.exports = {
	generateGrid,
	normalizeWords,
	renderGrid,
};
