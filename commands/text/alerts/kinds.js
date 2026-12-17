const runtime = require("../../../lib/serverops/runtime");
const alerts = require("../../../lib/serverops/alerts");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000001-4d55-4a1e-9c31-0a6f8e2b11c4",
	name: "kinds",
	parent: "alerts",
	description: "Show supported alert kinds.",
	slash: false,
	dmUse: false,

	async execute(message) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const skipped = Object.entries(alerts.SKIPPED).map(([kind, reason]) => `• ${kind}: ${reason}`);
		return message.reply(buildMessage(`**Supported:** ${alerts.SUPPORTED.join(", ")}\n\n**Not supported yet:**\n${skipped.join("\n")}`));
	},
};
