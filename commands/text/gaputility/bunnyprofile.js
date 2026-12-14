const { defineCommand } = require("../../../lib/utility/defineCommand");
const { PermissionsBitField } = require("discord.js");
const { runProfile } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "decbd20f-4c5c-48da-bc3c-a6d2bdfa19e9",
	name: "bunnyprofile",
	aliases: ["hopprofile"],
	description: "Set Cassie's name, avatar, banner, or bio for this server.",
	dm: false,
	userPerms: [PermissionsBitField.Flags.ManageGuild],
	run: runProfile,
});
