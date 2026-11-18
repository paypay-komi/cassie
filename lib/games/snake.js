function randomFood(snake, width, height) {
	const occupied = new Set(snake.map(([x, y]) => `${x},${y}`));
	const free = [];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!occupied.has(`${x},${y}`)) free.push([x, y]);
		}
	}
	return free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

function createSnake(width = 10, height = 10) {
	const centerX = Math.floor(width / 2);
	const centerY = Math.floor(height / 2);
	const snake = [
		[centerX, centerY],
		[centerX - 1, centerY],
		[centerX - 2, centerY],
	];
	return {
		width,
		height,
		snake,
		direction: [1, 0],
		food: randomFood(snake, width, height),
		score: 0,
		over: false,
	};
}

function setDirection(game, dx, dy) {
	if (game.over) return false;
	if (dx === -game.direction[0] && dy === -game.direction[1]) return false;
	game.direction = [dx, dy];
	return true;
}

function step(game) {
	if (game.over) return { moved: false, ate: false };
	const [headX, headY] = game.snake[0];
	const next = [headX + game.direction[0], headY + game.direction[1]];

	if (next[0] < 0 || next[0] >= game.width || next[1] < 0 || next[1] >= game.height) {
		game.over = true;
		return { moved: false, ate: false };
	}

	const ate = Boolean(game.food && next[0] === game.food[0] && next[1] === game.food[1]);
	const body = ate ? game.snake : game.snake.slice(0, -1);
	if (body.some(([x, y]) => x === next[0] && y === next[1])) {
		game.over = true;
		return { moved: false, ate: false };
	}

	game.snake.unshift(next);
	if (ate) {
		game.score++;
		game.food = randomFood(game.snake, game.width, game.height);
	} else {
		game.snake.pop();
	}
	return { moved: true, ate };
}

function render(game) {
	const grid = Array.from({ length: game.height }, () => Array(game.width).fill("·"));
	if (game.food) grid[game.food[1]][game.food[0]] = "★";
	game.snake.forEach(([x, y], index) => {
		grid[y][x] = index === 0 ? "@" : "o";
	});
	return grid.map((line) => line.join(" ")).join("\n");
}

module.exports = {
	createSnake,
	render,
	setDirection,
	step,
};
