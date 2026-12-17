const community = require("../../../lib/serverops/community");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11d1",
	name: "categories",
	parent: "trivia",
	description: "List trivia categories.",
	slash: false,
	dmUse: false,

	async execute(message) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		return message.reply(buildMessage(`${Object.keys(community.TRIVIA).join(", ")}`));
	},
};
