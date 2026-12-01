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
	commandId: "16f5665a-d2f5-4566-adae-ee3466903a76",
	name: "disable",
	description: "Disable the boost system or a feature",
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
					enabled: false,
					notificationsEnabled: false,
					rewardsEnabled: false,
					trackingEnabled: false,
					milestonesEnabled: false,
				});
				return ok(
					message,
					await theme("boostDisabledAll"),
				);
			}
			const field = FEATURES[key];
			await updateConfig(prisma, message.guild.id, { [field]: false });
			return ok(
				message,
				await theme("boostDisabledFeature", { feature: key }),
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
