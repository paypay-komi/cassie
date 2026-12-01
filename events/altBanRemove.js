const banTracker = require("../lib/alt/banTracker");
const relationshipEngine = require("../lib/alt/relationshipEngine");

module.exports = {
	name: "guildBanRemove",
	description: "Marks bans inactive for cross-server alt detection",

	async execute(client, guildBan) {
		const prisma = client?.db?.prisma;
		if (!prisma) return;
		const { guild } = guildBan;
		const user = guildBan.user;
		if (!guild || !user) return;

		await banTracker
			.recordUnban(prisma, { guildId: guild.id, userId: user.id })
			.catch(() => {});
		await relationshipEngine
			.recordObservation(prisma, {
				userId: user.id,
				guildId: guild.id,
				type: "unban",
				source: "audit",
			})
			.catch(() => {});
	},
};
