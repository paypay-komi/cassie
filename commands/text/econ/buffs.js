const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "b94b67db-5d7e-45f0-af1d-65fc8b774b34",
	name: "buffs",
	aliases: ["hopbuffs"],
	description: "Show the buffs currently on your ears.",
	usage: "buffs",
});
