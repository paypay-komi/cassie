const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "82c2cddf-709d-464a-921d-8f1d8f0add5f",
	name: "econotify",
	aliases: ["hopnotify"],
	description: "Turn your burrow level and buff notices on or off.",
	usage: "econotify [on|off]",
});
