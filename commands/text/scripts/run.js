const runtime = require("../../../lib/serverops/runtime");
const { buildMessage } = require("../../../lib/v2Reply");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c6",
	name: "run",
	parent: "scripts",
	description: "Run a script.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		if (!message.guild) return message.reply(buildMessage("This command only works in a server."));
		const name = cleanName(args[0]);
		if (!name) return message.reply(buildMessage("Usage: `scripts run name`."));
		return runtime.runNamedScript(message, name, args.slice(1));
	},
};
