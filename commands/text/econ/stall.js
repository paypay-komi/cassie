const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "ef77368e-6be0-467b-871a-17d2ca188635",
	name: "stall",
	aliases: ["bunmarket"],
	description: "Player market: list, search, buy, and expand your stall.",
	usage: "stall [list|search|buy|expand]",
});
