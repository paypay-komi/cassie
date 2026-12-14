const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runRandomColor } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "e88a9023-33e9-4f9d-9839-a64c9682f5c2",
	name: "randswatch",
	aliases: ["binkyswatch"],
	description: "Pick a random colour.",
	dm: true,
	komiEgg: true,
	run: runRandomColor,
});
