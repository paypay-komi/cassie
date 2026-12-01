// Future-join alt detection. Runs only when the guild has opted out of
// checking existing members during ban scans; the join-time scan is bounded by
// the investigation account limit.
const { Events } = require("discord.js");
const altConfig = require("../lib/alt/config");
const joinScan = require("../lib/alt/joinScan");
const { getLogger } = require("../lib/logger");

const log = getLogger("AltJoinDetection");

module.exports = {
	name: Events.GuildMemberAdd,
	description: "Checks a new member against active bans when future-join scans are enabled",

	async execute(client, member) {
		if (!member?.guild || !member.user || member.user.bot) return;
		const prisma = client.db?.prisma;
		if (!prisma) return;

		let cfg;
		try {
			cfg = await prisma.altDetectionConfig.findUnique({
				where: { guildId: member.guild.id },
				include: {
					exemptions: true,
					rules: { orderBy: { minConfidence: "asc" } },
				},
			});
		} catch {
			return;
		}
		if (!cfg?.enabled || cfg.checkExistingMembersOnBan !== false) return;
		if (!cfg.banChecksEnabled) return;

		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (altConfig.isExempt(cfg, member.id, roleIds)) return;

		await joinScan
			.scanMember({
				client,
				prisma,
				guildId: member.guild.id,
				userId: member.id,
				config: cfg,
			})
			.catch((err) =>
				log.warn?.(`join scan failed for ${member.id}: ${err.message}`),
			);
	},
};