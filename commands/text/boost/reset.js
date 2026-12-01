const { PermissionsBitField } = require("discord.js");
const { resetGuildConfig } = require("../../../lib/boost/config");
const {
	ok,
	warn,
	fail,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "c4949657-2d41-4ae6-bcc7-8056620f79ba",
	name: "reset",
	description: "Reset boost settings, messages, or rewards",
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const scope = String(args[0] || "").toLowerCase();
			const confirmed = String(args[1] || "").toLowerCase() === "confirm";
			if (!["settings", "messages", "rewards", "all"].includes(scope)) {
				return fail(
					message,
					"## Reset Scope Required\nUse `c.boost reset settings|messages|rewards|all confirm`.",
				);
			}
			if (!confirmed) {
				return warn(
					message,
					`## Confirm Reset\nThis will reset **${scope}** boost data. Run \`c.boost reset ${scope} confirm\` to continue.\n\n-# Resetting rewards does not remove roles already granted.`,
				);
			}
			await resetGuildConfig(message.client.db.prisma, message.guild.id, scope);
			return ok(
				message,
				`## Reset Complete\n**${scope}** boost data has been reset.${scope === "rewards" || scope === "all" ? "\n\nExisting role grants were left in place." : ""}`,
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
