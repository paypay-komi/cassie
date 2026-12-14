const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runDocsLink } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "5c32eb54-c40a-41cb-861f-77ef3b3f18e5",
	name: "hopdocs",
	aliases: ["burrowdocs"],
	description: "Link to Cassie's docs.",
	dm: true,
	run: runDocsLink,
});
