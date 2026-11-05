const { PermissionsBitField } = require("discord.js");
const { ensureGuildData } = require("../../../lib/boost/config");
const {
	getGuildHealth,
	getTrackedMembers,
} = require("../../../lib/boost/service");
const {
	reply,
	configSummary,
	memberStateLine,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "2b3c4d5e-6f7a-4b2c-8d3e-4f5a6b7c8d9e",
	name: "status",
	description: "Show the current boost system status",
	aliases: ["overview"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const { config, templates, rules } = await ensureGuildData(
				prisma,
				guild.id,
			);
			const health = await getGuildHealth(prisma, guild.id);
			const tracked = await getTrackedMembers(prisma, guild.id, 5);
			const lines = [
				"## Boost System Status",
				configSummary({ config, templates, rules, health, guild }),
			];
			if (tracked.length) {
				lines.push(
					"",
					"**Top tracked members:**",
					...tracked.map((state) => memberStateLine(state)),
				);
			}
			lines.push(
				"",
				"-# Configure with `c.boost config`, edit messages with `c.boost message`, manage roles with `c.boost role` and `c.boost milestone`.",
			);
			return reply(message, lines.join("\n"), 0xf47fff);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
