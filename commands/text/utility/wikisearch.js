const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runWiki } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "5819e836-9986-4cd6-927a-5acf74fd282f",
	name: "wikisearch",
	aliases: ["hopwiki"],
	description: "Search Wikipedia.",
	dm: true,
	run: runWiki,
});
