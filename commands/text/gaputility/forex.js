const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runForex } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "49c7f4b4-83a4-40ff-ad6f-2b647191ed8f",
	name: "forex",
	aliases: ["carrotfx"],
	description: "Convert between currencies.",
	dm: true,
	run: runForex,
});
