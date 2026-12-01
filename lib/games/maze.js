const DIRECTIONS = [
	[2, 0, 1, 0],
	[0, 2, 0, 1],
	[-2, 0, -1, 0],
	[0, -2, 0, -1],
];

const FOV = 43;

const WALL_CHARS = {
	intersection: "╋",
	vertical: "┃",
	horizontal: "━",
	uptee: "┻",
	downtee: "┳",
	righttee: "┣",
	lefttee: "┫",
	tlcorner: "┛",
	trcorner: "┗",
	blcorner: "┓",
	brcorner: "┏",
	upchar: "╹",
	downchar: "╻",
	leftchar: "╸",
	rightchar: "╺",
	alone: "█",
};

function normalizeSize(value, fallback = 21) {
	const size = Number.parseInt(value, 10) || fallback;
	const clamped = Math.max(7, Math.min(41, size));
	return clamped % 2 === 0 ? clamped + 1 : clamped;
}

function generateMaze(width = 21, height = 21) {
	const w = normalizeSize(width);
	const h = normalizeSize(height);
	const grid = Array.from({ length: h }, () => Array(w).fill("#"));
	const stack = [[1, 1]];
	grid[1][1] = " ";

	while (stack.length) {
		const [x, y] = stack[stack.length - 1];
		const options = DIRECTIONS
			.map(([dx, dy, wx, wy]) => [x + dx, y + dy, x + wx, y + wy])
			.filter(([nx, ny]) => nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === "#");

		if (!options.length) {
			stack.pop();
			continue;
		}

		const [nx, ny, wx, wy] = options[Math.floor(Math.random() * options.length)];
		grid[wy][wx] = " ";
		grid[ny][nx] = " ";
		stack.push([nx, ny]);
	}

	grid[h - 2][w - 2] = " ";

	return { grid, width: w, height: h, start: [1, 1], end: [w - 2, h - 2] };
}

function canMove(maze, x, y) {
	return y >= 0 && y < maze.grid.length && x >= 0 && x < maze.grid[0].length && maze.grid[y][x] !== "#";
}

function wallAt(maze, x, y) {
	const height = maze.grid.length;
	const width = maze.grid[0].length;
	const up = y > 0 && maze.grid[y - 1][x] === "#";
	const down = y < height - 1 && maze.grid[y + 1][x] === "#";
	const left = x > 0 && maze.grid[y][x - 1] === "#";
	const right = x < width - 1 && maze.grid[y][x + 1] === "#";

	if (up && down && left && right) return WALL_CHARS.intersection;
	if (up && down && left) return WALL_CHARS.lefttee;
	if (up && down && right) return WALL_CHARS.righttee;
	if (down && left && right) return WALL_CHARS.downtee;
	if (up && left && right) return WALL_CHARS.uptee;
	if (up && left) return WALL_CHARS.tlcorner;
	if (up && right) return WALL_CHARS.trcorner;
	if (down && left) return WALL_CHARS.blcorner;
	if (down && right) return WALL_CHARS.brcorner;
	if (up && down) return WALL_CHARS.vertical;
	if (down) return WALL_CHARS.downchar;
	if (up) return WALL_CHARS.upchar;
	if (left && right) return WALL_CHARS.horizontal;
	if (right) return WALL_CHARS.rightchar;
	if (left) return WALL_CHARS.leftchar;
	return WALL_CHARS.alone;
}

function viewBounds(maze, position) {
	const height = maze.grid.length;
	const width = maze.grid[0].length;
	const half = Math.floor(FOV / 2);

	let startRow = position[1] - half;
	let endRow = position[1] + Math.ceil(FOV / 2);
	if (startRow < 0) {
		endRow += Math.abs(startRow);
		startRow = 0;
	}
	if (endRow > height) {
		startRow -= endRow - height;
		endRow = height;
	}

	let startCol = position[0] - half;
	let endCol = position[0] + Math.ceil(FOV / 2);
	if (startCol < 0) {
		endCol += Math.abs(startCol);
		startCol = 0;
	}
	if (endCol > width) {
		startCol -= endCol - width;
		endCol = width;
	}

	return {
		startRow: Math.max(0, Math.min(startRow, height - 1)),
		endRow: Math.max(0, Math.min(endRow, height)),
		startCol: Math.max(0, Math.min(startCol, width - 1)),
		endCol: Math.max(0, Math.min(endCol, width)),
	};
}

function renderMaze(maze, position = maze.start, path = null) {
	const { startRow, endRow, startCol, endCol } = viewBounds(maze, position);
	const lines = [];

	for (let y = startRow; y < endRow; y++) {
		let line = "";
		for (let x = startCol; x < endCol; x++) {
			if (x === position[0] && y === position[1]) {
				line += "*";
			} else if (path?.has(`${x},${y}`) && maze.grid[y][x] !== "#") {
				line += ".";
			} else if (maze.grid[y][x] === "#") {
				line += wallAt(maze, x, y);
			} else {
				line += " ";
			}
		}
		lines.push(line);
	}

	return lines.join("\n");
}

function solved(maze, position) {
	return position[0] === maze.end[0] && position[1] === maze.end[1];
}

function findPath(maze, start = maze.start, end = maze.end) {
	const queue = [start];
	const visited = new Set([`${start[0]},${start[1]}`]);
	const parents = new Map();

	while (queue.length) {
		const [x, y] = queue.shift();
		if (x === end[0] && y === end[1]) {
			const path = new Set();
			let current = `${x},${y}`;
			while (parents.has(current)) {
				const [px, py] = parents.get(current);
				if (!(px === start[0] && py === start[1])) path.add(`${px},${py}`);
				current = `${px},${py}`;
			}
			return path;
		}

		for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
			const nx = x + dx;
			const ny = y + dy;
			const key = `${nx},${ny}`;
			if (!canMove(maze, nx, ny) || visited.has(key)) continue;
			visited.add(key);
			parents.set(key, [x, y]);
			queue.push([nx, ny]);
		}
	}

	return null;
}

module.exports = {
	canMove,
	findPath,
	generateMaze,
	normalizeSize,
	renderMaze,
	solved,
};
