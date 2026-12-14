const { defineCommand } = require("../../../lib/utility/defineCommand");
const { PermissionsBitField } = require("discord.js");
const { runAudit } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "658d4a6a-06bf-4ad7-9b83-080d92b3d515",
	name: "burrowlog",
	aliases: ["hopaudit"],
	description: "See who changed dashboard settings.",
	dm: false,
	userPerms: [PermissionsBitField.Flags.ManageGuild],
	run: runAudit,
});
