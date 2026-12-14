const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "76e54acc-d9c6-4cd6-a440-fd7d3d344dce",
	name: "claimcode",
	aliases: ["promocode"],
	description: "Redeem a promo code. Managers can create one.",
	usage: "claimcode <code> | create <code> <carrots> [uses]",
});
