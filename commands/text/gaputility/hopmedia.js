const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runMedia } = require("../../../lib/utility/runRoom");

module.exports = defineCommand({
	commandId: "ba7d0e41-6b19-420f-95cb-bc566f1f7457",
	name: "hopmedia",
	aliases: ["burrowmedia"],
	description: "Pull media from a social link when a public page allows it.",
	dm: true,
	run: runMedia,
});
