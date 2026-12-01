const COLORS = ["R", "Y", "G", "B"];
const COLOR_NAMES = { R: "Red", Y: "Yellow", G: "Green", B: "Blue" };
const COLOR_EMOJI = { R: "🔴", Y: "🟡", G: "🟢", B: "🔵", W: "🌈" };
const VALUE_LABELS = {
	skip: "Skip",
	reverse: "Reverse",
	draw2: "Draw Two",
	wild: "Wild",
	wild4: "Wild Draw Four",
};

let nextCardId = 1;

function makeCard(color, value) {
	return { id: `card-${nextCardId++}`, color, value };
}

function createDeck() {
	const deck = [];
	for (const color of COLORS) {
		deck.push(makeCard(color, "0"));
		for (let value = 1; value <= 9; value++) {
			deck.push(makeCard(color, String(value)));
			deck.push(makeCard(color, String(value)));
		}
		for (const value of ["skip", "reverse", "draw2"]) {
			deck.push(makeCard(color, value));
			deck.push(makeCard(color, value));
		}
	}
	for (let i = 0; i < 4; i++) {
		deck.push(makeCard("W", "wild"));
		deck.push(makeCard("W", "wild4"));
	}
	return deck;
}

function shuffle(values) {
	const result = [...values];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

function recycleDiscard(game) {
	if (game.discard.length < 2) return;
	const top = game.discard[game.discard.length - 1];
	game.deck = shuffle(game.discard.slice(0, -1));
	game.discard = [top];
}

function drawCards(game, count) {
	const drawn = [];
	for (let i = 0; i < count; i++) {
		if (!game.deck.length) recycleDiscard(game);
		if (!game.deck.length) break;
		drawn.push(game.deck.pop());
	}
	return drawn;
}

function createGame(playerIds, handSize = 7) {
	const game = {
		players: playerIds.map((id) => ({ id, hand: [] })),
		deck: shuffle(createDeck()),
		discard: [],
		currentIndex: 0,
		direction: 1,
		currentColor: null,
		drawnThisTurn: false,
		winner: null,
	};

	for (let round = 0; round < handSize; round++) {
		for (const player of game.players) player.hand.push(...drawCards(game, 1));
	}

	let starting = game.deck.pop();
	while (starting.color === "W") {
		game.deck.unshift(starting);
		starting = game.deck.pop();
	}
	game.discard.push(starting);
	game.currentColor = starting.color;
	return game;
}

function topCard(game) {
	return game.discard[game.discard.length - 1];
}

function canPlay(game, card) {
	if (card.color === "W") return true;
	return card.color === game.currentColor || card.value === topCard(game).value;
}

function nextIndex(game, offset = 1) {
	const length = game.players.length;
	return (game.currentIndex + game.direction * offset + length * 10) % length;
}

function advance(game, extra = 0) {
	const steps = 1 + extra;
	for (let i = 0; i < steps; i++) {
		game.currentIndex = (game.currentIndex + game.direction + game.players.length) % game.players.length;
	}
	game.drawnThisTurn = false;
}

function drawTo(game, playerIndex, count) {
	const drawn = drawCards(game, count);
	game.players[playerIndex].hand.push(...drawn);
	return drawn;
}

function playCard(game, playerIndex, cardId, chosenColor = null) {
	if (game.winner) return { ok: false, message: "The game is already over." };
	if (playerIndex !== game.currentIndex) return { ok: false, message: "It is not your turn." };

	const player = game.players[playerIndex];
	const index = player.hand.findIndex((card) => card.id === cardId);
	if (index === -1) return { ok: false, message: "That card is not in your hand." };

	const card = player.hand[index];
	if (!canPlay(game, card)) return { ok: false, message: "You cannot play that card." };
	if (card.color === "W" && !COLORS.includes(chosenColor)) {
		return { ok: false, message: "Choose a color for the wild card: R, Y, G, or B." };
	}

	player.hand.splice(index, 1);
	game.discard.push(card);
	game.currentColor = card.color === "W" ? chosenColor : card.color;

	let extra = 0;
	let drawnBy = null;
	let drawnCount = 0;
	const next = nextIndex(game);

	if (card.value === "skip") {
		extra = 1;
	} else if (card.value === "reverse") {
		if (game.players.length === 2) {
			extra = 1;
		} else {
			game.direction *= -1;
		}
	} else if (card.value === "draw2") {
		const drawn = drawTo(game, next, 2);
		drawnBy = game.players[next].id;
		drawnCount = drawn.length;
		extra = 1;
	} else if (card.value === "wild4") {
		const drawn = drawTo(game, next, 4);
		drawnBy = game.players[next].id;
		drawnCount = drawn.length;
		extra = 1;
	}

	if (!player.hand.length) {
		game.winner = player.id;
		return { ok: true, card, drawnBy, drawnCount, winner: player.id };
	}

	advance(game, extra);
	return { ok: true, card, drawnBy, drawnCount };
}

function drawForTurn(game, playerIndex) {
	if (game.winner) return { ok: false, message: "The game is already over." };
	if (playerIndex !== game.currentIndex) return { ok: false, message: "It is not your turn." };
	if (game.drawnThisTurn) return { ok: false, message: "You already drew this turn." };

	const drawn = drawCards(game, 1);
	game.players[playerIndex].hand.push(...drawn);
	game.drawnThisTurn = true;
	return { ok: true, card: drawn[0] || null };
}

function passTurn(game, playerIndex) {
	if (game.winner) return { ok: false, message: "The game is already over." };
	if (playerIndex !== game.currentIndex) return { ok: false, message: "It is not your turn." };
	advance(game);
	return { ok: true };
}

function cardLabel(card) {
	const value = VALUE_LABELS[card.value] || card.value;
	return card.color === "W" ? `🌈 ${value}` : `${COLOR_EMOJI[card.color]} ${value}`;
}

function renderHand(hand) {
	return hand.map((card, index) => `${index + 1}. ${cardLabel(card)}`).join("\n");
}

module.exports = {
	COLORS,
	COLOR_EMOJI,
	COLOR_NAMES,
	VALUE_LABELS,
	canPlay,
	cardLabel,
	createDeck,
	createGame,
	drawForTurn,
	nextIndex,
	passTurn,
	playCard,
	renderHand,
	topCard,
};
