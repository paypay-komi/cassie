const { buildMessage } = require("../../lib/v2Reply");

const HELP = [
	"## Alt detection",
	"Cross-server account intelligence built from consented verification and server bans.",
	"Shared IPs are evidence, not proof. Nothing is punished automatically unless you turn it on.",
	"",
	"`alt status` - configuration and queue counts",
	"`alt flags [status]` - recent detections (default: pending)",
	"`alt review <id> [dismiss|exempt|enforce]` - resolve a detection",
	"`alt lookup <user>` - linked accounts, bans, and detections",
	"`alt exempt <user|role> <id> [scope]` - add an exemption",
	"`alt unexempt <exemptionId>` - remove an exemption",
	"`alt purge <user> confirm` - delete stored IP-derived data for a user",
	"",
	"Dashboard: Server Settings -> Alt Detection.",
].join("\n");

module.exports = {
	commandId: "39e0bf9a-48d7-4536-a294-56889a8bee0c",
	name: "alt",
	description: "Cross-server alt detection: status, flags, lookup, review, exemptions.",
	usage: "alt [status|flags|review|lookup|exempt|unexempt|purge]",
	aliases: ["altdetect"],
	dmUse: false,
	category: {
		name: "Moderation",
		description: "Punish, jail, and keep the server clean.",
		order: 38,
	},

	async execute(message, args) {
		const sub = (args[0] || "").toLowerCase();
		const root = message.client?.textCommands?.get("alt");
		const subcommand = sub ? root?.subcommands?.[sub] : null;
		if (subcommand && subcommand !== module.exports) {
			return subcommand.execute(message, args.slice(1));
		}
		return message.reply(buildMessage(HELP, 0x5865f2));
	},
};