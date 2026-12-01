const { PermissionsBitField } = require("discord.js");
const { updateConfig } = require("../../../lib/boost/config");
const {
	ok,
	fail,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "5e6f7081-9c0d-4e3f-8061-7b8c9d0e1f20",
	name: "clear",
	description: "Clear boost channels or the legacy booster role",
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const what = String(args[0] || "").toLowerCase();
			if (!["channel", "admin", "role", "all"].includes(what)) {
				return fail(
					message,
					"## Unknown Target\nUse `c.boost clear channel|admin|role|all`.",
				);
			}
			const patch = {};
			if (what === "channel" || what === "all") patch.channelId = null;
			if (what === "admin" || what === "all") patch.adminChannelId = null;
			if (what === "role" || what === "all") patch.roleId = null;
			await updateConfig(message.client.db.prisma, message.guild.id, patch);
			return ok(
				message,
				`## Cleared\n**${what === "all" ? "Boost channels and legacy role" : `Boost ${what}`}** cleared.${what === "role" || what === "all" ? "\n\n-# Reward rules were not deleted. Use `c.boost role remove` or `c.boost milestone remove`." : ""}`,
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
