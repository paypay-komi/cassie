const { PermissionsBitField } = require("discord.js");
const { updateConfig } = require("../../../lib/boost/config");
const {
	ok,
	fail,
	handleError,
} = require("../../../lib/boost/commandHelpers");
const { renderGuildThemeMessage } = require("../../../lib/themes");

const FEATURES = {
	all: null,
	system: "enabled",
	enabled: "enabled",
	notifications: "notificationsEnabled",
	rewards: "rewardsEnabled",
	tracking: "trackingEnabled",
	milestones: "milestonesEnabled",
};

module.exports = {
	commandId: "e3233f34-e2ed-4f37-a77d-07a4289bc651",
	name: "enable",
	description: "Enable the boost system or a feature",
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const key = String(args[0] || "system").toLowerCase();
			const prisma = message.client.db.prisma;
			const theme = (k, vars) =>
				renderGuildThemeMessage(
					prisma,
					message.guild.id,
					k,
					vars,
				);
			if (!Object.prototype.hasOwnProperty.call(FEATURES, key)) {
				return fail(
					message,
					await theme("boostUnknownFeature"),
				);
			}
			if (key === "all") {
				await updateConfig(prisma, message.guild.id, {
					enabled: true,
					notificationsEnabled: true,
					rewardsEnabled: true,
					trackingEnabled: true,
					milestonesEnabled: true,
				});
				return ok(
					message,
					await theme("boostEnabledAll"),
				);
			}
			const field = FEATURES[key];
			await updateConfig(prisma, message.guild.id, { [field]: true });
			return ok(
				message,
				await theme("boostEnabledFeature", { feature: key }),
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
