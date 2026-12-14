const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "cfd398d2-5b06-4088-a68b-268995c077d1",
	name: "aistyle",
	aliases: ["replystyle"],
	description: "Pick an AI personality and reply style for local AI.",
	usage: "aistyle [personality] [style]",
});
