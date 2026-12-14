const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runEncode } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "bcc4886f-c3ab-4655-9f0a-70c7d7ea45bb",
	name: "b64enc",
	aliases: ["hopencode"],
	description: "Encode text as base64.",
	dm: true,
	run: runEncode,
});
