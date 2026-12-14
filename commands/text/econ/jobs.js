const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "7f9b8968-5e82-4b42-94d8-13ebe2826ace",
	name: "jobs",
	aliases: ["profession"],
	description: "Professions, shift minigame, perks, and the featured job.",
	usage: "jobs [join|shift|perks|featured]",
});
