const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "4239fe28-6c33-48c9-bcd9-ff23f27b5367",
	name: "auction",
	aliases: ["bunauction"],
	description: "Auctions: list an item, bid, or search.",
	usage: "auction [list|bid|search]",
});
