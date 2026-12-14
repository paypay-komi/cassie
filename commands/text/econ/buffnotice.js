const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "c0bbf36c-77fd-433a-9523-a3386e99d80e",
	name: "buffnotice",
	aliases: ["hopbuffnotice"],
	description: "Announce buffs and optionally give activators a role.",
	usage: "buffnotice [#channel] [@role]|off",
});
