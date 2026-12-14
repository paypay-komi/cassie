const { defineCommand } = require("../../../lib/utility/defineCommand");
const { PermissionsBitField } = require("discord.js");
const { runRegion } = require("../../../lib/utility/runRoom");

module.exports = defineCommand({
	commandId: "70a27632-32bf-438a-8285-f64786f9fa38",
	name: "vcregion",
	aliases: ["burrowregion"],
	description: "Pick a voice region and allow or deny people.",
	dm: false,
	userPerms: [PermissionsBitField.Flags.ManageChannels],
	run: runRegion,
});
