// Records a lightweight join observation for join-timing evidence. No IP is
// collected here; this only keeps user/guild/time metadata for alt detection.
const { Events } = require("discord.js");
const altConfig = require("../lib/alt/config");
const relationshipEngine = require("../lib/alt/relationshipEngine");
const { getLogger } = require("../lib/logger");

const log = getLogger("AltJoinObservation");

module.exports = {
	name: Events.GuildMemberAdd,
	description: "Records join timing for alt detection",

	async execute(client, member) {
		if (!member?.guild || !member.user || member.user.bot) return;
		const prisma = client.db?.prisma;
		if (!prisma) return;

		let cfg;
		try {
			cfg = await prisma.altDetectionConfig.findUnique({
				where: { guildId: member.guild.id },
				include: { exemptions: true },
			});
		} catch {
			return;
		}
		if (!cfg?.enabled) return;
		const wantJoin =
			cfg.joinTimingEnabled !== false && Number(cfg.joinTimingWeight) > 0;
		const wantShared =
			cfg.sharedServerEnabled !== false && Number(cfg.sharedServerWeight) > 0;
		if (!wantJoin && !wantShared) return;

		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (altConfig.isExempt(cfg, member.id, roleIds)) return;

		await relationshipEngine
			.recordObservation(prisma, {
				userId: member.id,
				guildId: member.guild.id,
				type: "join",
				source: "join",
			})
			.catch((err) =>
				log.warn?.(`could not record join for ${member.id}: ${err.message}`),
			);
	},
};