/**
 * Per-guild "x-fix channels", kept in Cassie's existing GuildSettingsObject
 * table under its own row id, so there is NO schema change or migration.
 *
 *   row id "spore_settings", data = { guilds: { [guildId]: { xfixChannels: [] } } }
 *
 * Reads come from a small in-memory cache. Writes re-read the row first, so a
 * second shard process can't clobber another guild's list.
 */
const ROW_ID = "spore_settings";

/** @param {() => import("@prisma/client").PrismaClient} getPrisma lazy, so tests need no database */
function createPrismaStore(getPrisma) {
	let cache = null;

	async function fetchRow() {
		const row = await getPrisma().guildSettingsObject.findUnique({ where: { id: ROW_ID } });
		const data = row?.data && typeof row.data === "object" ? row.data : {};
		return { guilds: {}, ...data };
	}

	return {
		async getXfixChannels(guildId) {
			cache ??= await fetchRow();
			return cache.guilds[guildId]?.xfixChannels ?? [];
		},
		/** @returns {Promise<boolean>} true if the channel is now ON */
		async toggleXfixChannel(guildId, channelId) {
			const data = await fetchRow();
			const g = (data.guilds[guildId] ??= { xfixChannels: [] });
			const i = g.xfixChannels.indexOf(channelId);
			if (i === -1) g.xfixChannels.push(channelId);
			else g.xfixChannels.splice(i, 1);
			await getPrisma().guildSettingsObject.upsert({
				where: { id: ROW_ID },
				update: { data },
				create: { id: ROW_ID, data },
			});
			cache = data;
			return i === -1;
		},
		flush() {},
	};
}

module.exports = { createPrismaStore, ROW_ID };
