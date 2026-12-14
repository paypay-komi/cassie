const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "62cebf9c-8c27-4d92-b4fd-f350a8056d1d",
	name: "aipersona",
	aliases: ["aicharacter"],
	description: "Channel bunnies that chat and welcome new members.",
	usage: "aipersona [add|list|remove]",
});
