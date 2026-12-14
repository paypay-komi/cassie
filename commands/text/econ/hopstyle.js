const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "cfd398d2-5b06-4088-a68b-268995c077d1",
	name: "hopstyle",
	aliases: ["aistyle"],
	description: "Pick a bunny personality and reply style for local AI.",
	usage: "hopstyle [personality] [style]",
});
