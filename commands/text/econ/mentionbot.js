const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "bd5fee38-09aa-401f-bbda-681d03f3e05e",
	name: "mentionbot",
	aliases: ["chatbot"],
	description: "Server bunny that answers when Cassie is mentioned.",
	usage: "mentionbot [on|off|persona <words>]",
});
