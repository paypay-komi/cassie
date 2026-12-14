const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runPartners } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "23692ed7-e661-40fc-87a6-40a29e68bf3a",
	name: "burrowpals",
	aliases: ["hoppartners"],
	description: "List partner communities.",
	dm: true,
	run: runPartners,
});
