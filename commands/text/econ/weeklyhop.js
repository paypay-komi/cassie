const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "9a8da19c-6d74-4920-bcf3-0da823455271",
	name: "weeklyhop",
	aliases: ["weeklyreward"],
	description: "Claim the weekly carrot and fluff reward.",
	usage: "weeklyhop",
});
