// AI-assisted: handles the persistent verification panel button. Replies with a
// one-time signed link so the member can complete verification in a browser.
const { Events, MessageFlags } = require("discord.js");
const altGuard = require("../lib/altGuard");
const { buildVerifyUrl } = require("../lib/verifyToken");
const { ensureVerifiedRole } = require("../lib/verifyRoles");
const { getLogger } = require("../lib/logger");

const log = getLogger("AltGuardPanel");

module.exports = {
	name: Events.InteractionCreate,
	description: "Handles the verification panel button",

	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		if (interaction.customId !== "altguard_verify") return;
		if (!interaction.guildId) return;

		const guildId = interaction.guildId;
		const userId = interaction.user.id;

		try {
			const cfg = await altGuard.getConfig(client.db.prisma, guildId);
			if (!cfg?.enabled || !cfg.verificationEnabled) {
				return interaction.reply({
					content: "Verification is not currently active on this server.",
					flags: MessageFlags.Ephemeral,
				});
			}

			const roleIds = interaction.member?.roles?.cache
				? [...interaction.member.roles.cache.keys()]
				: [];
			if (altGuard.isExempt(cfg, userId, roleIds)) {
				return interaction.reply({
					content: "You're exempt from verification.",
					flags: MessageFlags.Ephemeral,
				});
			}

			const existing = await client.db.prisma.memberVerification.findUnique({
				where: { guildId_userId: { guildId, userId } },
			});
			if (existing?.status === "verified") {
				const member = interaction.member?.roles
					? interaction.member
					: await interaction.guild.members.fetch(userId).catch(() => null);
				const role = await ensureVerifiedRole(
					member,
					cfg,
					"Alt-guard: restore verified role",
				);
				if (role.ok) {
					return interaction.reply({
						content: "You're already verified. ✅",
						flags: MessageFlags.Ephemeral,
					});
				}
				log.warn?.(
					`could not restore verified role for ${userId}: ${role.error}`,
				);
				return interaction.reply({
					content:
						"You're verified, but I couldn't give you the verified role. Please ask a moderator to check my role permissions (Manage Roles, and my role must be above the verified role).",
					flags: MessageFlags.Ephemeral,
				});
			}

			const ttlMs = (cfg.verifyLinkTtlMinutes || 30) * 60 * 1000;
			const url = buildVerifyUrl(guildId, userId, ttlMs);
			if (!url) {
				return interaction.reply({
					content: "Verification links aren't configured on this server yet.",
					flags: MessageFlags.Ephemeral,
				});
			}

			const minutes = cfg.verifyLinkTtlMinutes || 30;
			return interaction.reply({
				content: `[Open the verification page](${url})\n\nThis link is personal to you and expires in ${minutes} minutes.`,
				flags: MessageFlags.Ephemeral,
			});
		} catch (err) {
			require("../lib/logger")
				.getLogger("AltGuardPanel")
				.error?.(err.stack || String(err));
			if (!interaction.replied && !interaction.deferred) {
				await interaction
					.reply({
						content: "Something went wrong. Please try again.",
						flags: MessageFlags.Ephemeral,
					})
					.catch(() => {});
			}
		}
	},
};
