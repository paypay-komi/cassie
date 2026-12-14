const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runUserBanner } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "11c8809c-66d4-452c-b0f2-051e4f85bfbb",
	name: "userbanner",
	aliases: ["hopbanner"],
	description: "Show a user's banner.",
	dm: true,
	run: runUserBanner,
});
