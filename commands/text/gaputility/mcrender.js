const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runMcRender } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "a76d8484-c2dc-4d41-918c-6ebd93b447e0",
	name: "mcrender",
	aliases: ["hoprender"],
	description: "Render a Minecraft avatar, head, or body.",
	dm: true,
	run: runMcRender,
});
