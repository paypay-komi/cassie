const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "15998597-7c6d-4a14-b8c2-553597dc1398",
	name: "econranks",
	aliases: ["granks"],
	description: "Rankings for worth, the season, or a profession.",
	usage: "econranks [event|job]",
});
