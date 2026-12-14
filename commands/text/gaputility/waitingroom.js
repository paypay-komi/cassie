const { defineCommand } = require("../../../lib/utility/defineCommand");
const { PermissionsBitField } = require("discord.js");
const { runWaiting } = require("../../../lib/utility/runRoom");

module.exports = defineCommand({
	commandId: "c9cd50cb-c467-4477-89f1-85318ca0f11b",
	name: "waitingroom",
	aliases: ["hopwait"],
	description: "Make people ask before they hop into a voice channel.",
	dm: false,
	userPerms: [PermissionsBitField.Flags.ManageChannels],
	run: runWaiting,
});
