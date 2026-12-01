const path = require("path");
const fs = require("fs/promises");
const sharp = require("sharp");

const PIECE_NAMES = {
	w: { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" },
	b: { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" },
};
const PIECE_ROOT = path.join(__dirname, "..", "..", "assets", "chess_pieces", "default-theme");
const bufferCache = new Map();
const resizedCache = new Map();

async function loadPiece(color, type, tile) {
	const folder = color === "w" ? "light" : "dark";
	const file = path.join(PIECE_ROOT, folder, `${PIECE_NAMES[color][type]}.png`);
	if (!bufferCache.has(file)) {
		bufferCache.set(file, await fs.readFile(file));
	}
	const key = `${file}@${tile}`;
	if (!resizedCache.has(key)) {
		const resized = await sharp(bufferCache.get(file))
			.resize(tile, tile, { fit: "contain" })
			.png()
			.toBuffer();
		resizedCache.set(key, resized);
	}
	return resizedCache.get(key);
}

async function renderChessBoard(game, size = 1000) {
	const margin = Math.round(size / 20);
	const tile = size / 8;
	const total = size + margin;

	const tiles = [];
	const labels = [];
	for (let j = 0; j < 8; j++) {
		labels.push(
			`<text x="${margin + j * tile + tile / 2}" y="${margin / 2}" font-family="Arial" font-size="${Math.floor(margin / 3)}" fill="white" text-anchor="middle" dominant-baseline="middle">${j}</text>`,
		);
	}
	for (let i = 0; i < 8; i++) {
		labels.push(
			`<text x="${margin / 2}" y="${margin + i * tile + tile / 2}" font-family="Arial" font-size="${Math.floor(margin / 3)}" fill="white" text-anchor="middle" dominant-baseline="middle">${i}</text>`,
		);
		for (let j = 0; j < 8; j++) {
			const fill = (i + j) % 2 === 0 ? "#EEDDCC" : "#DDAA99";
			tiles.push(
				`<rect x="${margin + j * tile}" y="${margin + i * tile}" width="${tile}" height="${tile}" fill="${fill}"/>`,
			);
		}
	}

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${total}">
		<rect width="${total}" height="${total}" fill="#000000"/>
		${tiles.join("")}
		${labels.join("")}
	</svg>`;

	const board = game.board();
	const overlay = [];
	for (let i = 0; i < 8; i++) {
		for (let j = 0; j < 8; j++) {
			const piece = board[i][j];
			if (!piece) continue;
			const resized = await loadPiece(piece.color, piece.type, Math.round(tile));
			overlay.push({
				input: resized,
				left: Math.round(margin + j * tile),
				top: Math.round(margin + i * tile),
			});
		}
	}

	return sharp(Buffer.from(svg)).composite(overlay).png().toBuffer();
}

module.exports = { renderChessBoard };
