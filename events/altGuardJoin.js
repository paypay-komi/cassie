// AI-assisted: on join, optionally give the unverified role and DM a one-time
// verification link. No IP is involved until the member opens the web page.
const { Events } = require("discord.js");
const altGuard = require("../lib/altGuard");
const { buildVerifyUrl } = require("../lib/verifyToken");
const unverifiedCheck = require("../lib/unverifiedCheck");
const { getLogger } = require("../lib/logger");

const log = getLogger("AltGuardJoin");

module.exports = {
	name: Events.GuildMemberAdd,
	description: "Sends the verification link and unverified role on join",

	async execute(client, member) {
		if (!member?.guild) return;
		if (!member.user || member.user.bot) return;

		const guild = member.guild;
		let cfg;
		try {
			cfg = await altGuard.getConfig(client.db.prisma, guild.id);
		} catch {
			return;
		}
		if (!cfg?.enabled || !cfg.verificationEnabled) return;

		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (altGuard.isExempt(cfg, member.id, roleIds)) return;
		if (cfg.verifyRoleId && roleIds.includes(cfg.verifyRoleId)) return;

		if (cfg.unverifiedRoleId && !roleIds.includes(cfg.unverifiedRoleId)) {
			await member.roles
				.add(cfg.unverifiedRoleId, "Alt-guard: awaiting verification")
				.catch((err) =>
					log.warn?.(`could not add unverified role in ${guild.id}: ${err.message}`),
				);
		}

		await client.db.prisma.memberVerification
			.upsert({
				where: { guildId_userId: { guildId: guild.id, userId: member.id } },
				create: { guildId: guild.id, userId: member.id, status: "pending" },
				update: {},
			})
			.catch(() => {});

		await unverifiedCheck
			.schedule(client.db.prisma, cfg, {
				guildId: guild.id,
				userId: member.id,
				joinedAt: member.joinedTimestamp || Date.now(),
			})
			.catch((err) =>
				log.warn?.(`could not schedule unverified check in ${guild.id}: ${err.message}`),
			);

		if (!cfg.verifyDmEnabled) return;

		const ttlMs = (cfg.verifyLinkTtlMinutes || 30) * 60 * 1000;
		const url = buildVerifyUrl(guild.id, member.id, ttlMs);
		if (!url) return;

		const text = altGuard.messageFor(cfg, "verifyDmMessage", {
			guild: guild.name,
			link: url,
			retentionDays: "an unlimited number of",
		});

		await member.send({ content: text }).catch(() => {});
	},
};
