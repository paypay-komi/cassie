const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const altConfig = require("../../../lib/alt/config");
const db = require("../../../db");

function idFrom(input) {
	return String(input || "").replace(/[^0-9]/g, "");
}

module.exports = {
	commandId: "d86b5c47-b71d-4f24-a967-c9c4bf596dc1",
	name: "unexempt",
	parent: "alt",
	aliases: ["remove-exemption"],
	description: "Remove an alt detection exemption.",
	usage: "alt unexempt <exemptionId> OR alt unexempt <user|role> <id>",
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	dmUse: false,

	async execute(message, args) {
		const prisma = db.prisma;
		const first = (args[0] || "").trim();
		if (!first) {
			return message.reply(
				buildMessage(
					"Usage: `alt unexempt <exemptionId>` or `alt unexempt <user|role> <id>`.",
					0xe05252,
				),
			);
		}

		let result;
		if (["user", "role"].includes(first.toLowerCase())) {
			const targetType = first.toLowerCase();
			const targetId = idFrom(args[1]);
			if (!targetId) {
				return message.reply(buildMessage("That is not a valid target ID.", 0xe05252));
			}
			result = await prisma.altExemption.deleteMany({
				where: { guildId: message.guildId, targetType, targetId },
			});
		} else {
			result = await prisma.altExemption.deleteMany({
				where: { id: first, guildId: message.guildId },
			});
		}

		altConfig.invalidate(message.guildId);
		if (!result.count) {
			return message.reply(
				buildMessage("No matching exemption was found in this server.", 0xe05252),
			);
		}
		return message.reply(
			buildMessage(`Removed ${result.count} exemption${result.count === 1 ? "" : "s"}.`, 0x57f287),
		);
	},
};