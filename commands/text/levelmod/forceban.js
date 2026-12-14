const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "08401d70-e756-4764-9dce-b1f775498caf",
	name: "forceban",
	parent: "levelmod",
	description: "Ban a user id who is not in the burrow.",
	usage: "levelmod forceban <id> [length] [reason]",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.BanMembers],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("forceban", message, args);
	},
};
