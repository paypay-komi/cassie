const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "28d57522-79fe-426f-9f13-956823a91f85",
	name: "quests",
	aliases: ["hopquests"],
	description: "Daily and weekly burrow quests.",
	usage: "quests [claim <id>]",
});
