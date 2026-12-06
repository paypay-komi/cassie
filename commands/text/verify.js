// AI-assisted: lets a member request a personal verification link via DM.
const { PermissionsBitField } = require("discord.js");
const altGuard = require("../../lib/altGuard");
const { buildVerifyUrl } = require("../../lib/verifyToken");
const { buildMessage } = require("../../lib/v2Reply");
const { ensureVerifiedRole } = require("../../lib/verifyRoles");
const { getLogger } = require("../../lib/logger");

const log = getLogger("AltGuardVerify");

module.exports = {
	commandId: "20cd7b46-3607-46fb-97be-992543fd06c2",
	name: "verify",
	description: "Get your personal link to verify and access this server.",
	usage: "verify",
	aliases: ["verification"],
	dmUse: false,
	category: {
		name: "Moderation",
		emoji: "🔒",
		description: "Punish, jail, and keep the server clean.",
		order: 36,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],

	async execute(message) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const userId = message.author.id;

		const cfg = await altGuard.getConfig(prisma, guild.id);
		if (!cfg?.enabled || !cfg.verificationEnabled) {
			return message.reply(
				buildMessage("Verification isn't currently active on this server.", 0xe05252),
			);
		}

		const roleIds = message.member?.roles?.cache
			? [...message.member.roles.cache.keys()]
			: [];
		if (altGuard.isExempt(cfg, userId, roleIds)) {
			return message.reply(
				buildMessage("You're exempt from verification.", 0x5865f2),
			);
		}

		const existing = await prisma.memberVerification.findUnique({
			where: { guildId_userId: { guildId: guild.id, userId } },
		});
		if (existing?.status === "verified") {
			const role = await ensureVerifiedRole(
				message.member,
				cfg,
				"Alt-guard: restore verified role",
			);
			if (role.ok) {
				return message.reply(buildMessage("You're already verified. ✅", 0x57f287));
			}
			log.warn?.(
				`could not restore verified role for ${userId}: ${role.error}`,
			);
			return message.reply(
				buildMessage(
					"You're verified, but I couldn't give you the verified role. A moderator needs to check that my role is above the verified role and that I have Manage Roles.",
					0xe05252,
				),
			);
		}

		const ttlMs = (cfg.verifyLinkTtlMinutes || 30) * 60 * 1000;
		const url = buildVerifyUrl(guild.id, userId, ttlMs);
		if (!url) {
			return message.reply(
				buildMessage("Verification links aren't configured on this server yet.", 0xe05252),
			);
		}

		const text = altGuard.messageFor(cfg, "verifyDmMessage", {
			guild: guild.name,
			link: url,
			retentionDays: "an unlimited number of",
		});

		try {
			await message.author.send({ content: text });
		} catch {
			return message.reply(
				buildMessage(
					"I couldn't DM you — please enable direct messages from server members, then run `verify` again.",
					0xe05252,
				),
			);
		}

		return message.reply(
			buildMessage("Sent you a DM with your verification link. 📬", 0x57f287),
		);
	},
};
