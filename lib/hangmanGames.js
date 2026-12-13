const games = new Map();

function getGame(channelId) {
	return games.get(channelId) || null;
}

function setGame(channelId, game) {
	games.set(channelId, game);
}

function clearGame(channelId) {
	games.delete(channelId);
}

module.exports = { getGame, setGame, clearGame };
