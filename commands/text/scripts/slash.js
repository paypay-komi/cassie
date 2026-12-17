const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "b0000002-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "slash",
	parent: "scripts",
	description: "Slash sync note.",
	slash: false,
	dmUse: false,

	async execute(message) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		return message.reply(buildMessage("Scripts stay prefix commands. Cassie is not adding new slash commands."));
	},
};
