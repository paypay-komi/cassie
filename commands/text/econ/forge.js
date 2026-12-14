const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "16fcdc4d-a49c-4709-945c-bc61e18cfe6f",
	name: "forge",
	aliases: ["craftmix"],
	description: "List forge recipes and mix items together.",
	usage: "forge [mix <recipe>]",
});
