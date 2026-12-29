const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const altConfig = require("../../../lib/alt/config");
const altGuard = require("../../../lib/altGuard");
const db = require("../../../db");

const SCOPES = new Set(["all", "low", "medium", "high", "confirmed"]);

function idFrom(input) {
	return String(input || "").replace(/[^0-9]/g, "");
}

module.exports = {
	commandId: "7545071f-2ed8-4f6b-bcb8-876ce99415d5",
	name: "exempt",
	parent: "alt",
	aliases: ["exemption"],
	description: "Exempt a user or role from alt detection or enforcement.",
	usage: "alt exempt <user|role> <id> [all|low|medium|high|confirmed]",
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	dmUse: false,

	async execute(message, args) {
		const targetType = (args[0] || "").toLowerCase();
		const targetId = idFrom(args[1]);
		const scope = (args[2] || "all").toLowerCase();
		if (!["user", "role"].includes(targetType) || !targetId) {
			return message.reply(
				buildMessage(
					"Usage: `alt exempt <user|role> <id> [scope]`. Example: `alt exempt user 123456789012345678 all`.",
					0xe05252,
				),
			);
		}
		if (!altGuard.isSnowflake(targetId)) {
			return message.reply(buildMessage("That is not a valid user or role ID.", 0xe05252));
		}
		if (!SCOPES.has(scope)) {
			return message.reply(
				buildMessage(
					"Scope must be `all`, `low`, `medium`, `high`, or `confirmed` (100% confidence or manual evidence).",
					0xe05252,
				),
			);
		}

		const prisma = db.prisma;
		await altConfig.getConfig(prisma, message.guildId);
		await prisma.altExemption.upsert({
			where: {
				guildId_targetType_targetId_scope: {
					guildId: message.guildId,
					targetType,
					targetId,
					scope,
				},
			},
			create: {
				guildId: message.guildId,
				targetType,
				targetId,
				scope,
				createdBy: message.author.id,
			},
			update: {},
		});
		altConfig.invalidate(message.guildId);
		return message.reply(
			buildMessage(
				`Exemption added: ${targetType} \`${targetId}\` (scope: ${scope === "confirmed" ? "confirmed - 100% confidence or manual evidence" : scope}).`,
				0x57f287,
			),
		);
	},
};