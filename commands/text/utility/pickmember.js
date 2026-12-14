const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runPick } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "6b1bd11e-6ae1-45f9-a0ee-b5ccd19c2003",
	name: "pickmember",
	aliases: ["randmember"],
	description: "Pick a random server member, optionally from a role.",
	dm: false,
	komiEgg: true,
	run: runPick,
});
