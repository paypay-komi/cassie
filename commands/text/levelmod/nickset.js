const { PermissionsBitField } = require("discord.js");
module.exports = {
	commandId: "590c32c3-d5ca-4085-bdfd-4a1544162bbc",
	name: "nickset",
	parent: "levelmod",
	description: "Set or clear a nickname.",
	usage: "levelmod nickset <@bunny> <name|clear>",
	dmUse: false,
	requiredBotPermissions: [PermissionsBitField.Flags.ManageNicknames],
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("nickset", message, args);
	},
};
