const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runMcSkin } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "87ca0e28-724c-44b3-be94-86f0b7b96dff",
	name: "mcskin",
	aliases: ["hopskin"],
	description: "Show a Minecraft skin.",
	dm: true,
	run: runMcSkin,
});
