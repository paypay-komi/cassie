const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runInviteLink } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "293869b8-d420-4ae2-adc4-13b76d3e0e7c",
	name: "hopinvite",
	aliases: ["burrowinvite"],
	description: "Get Cassie's invite link.",
	dm: true,
	run: runInviteLink,
});
