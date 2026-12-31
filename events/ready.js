const { getLogger } = require("../lib/logger");
const prisma = require("../prisma/client");
const { closeStaleVoiceSessions } = require("../lib/activity");
const { restoreMusicSessions } = require("../lib/music/player");

module.exports = {
	name: "clientReady",
	async execute(client) {
		const log = getLogger("Ready");
		log.info(`Shard ready: ${client.user.tag}`);
		log.info(`Logged in as ${client.user.tag} (ID: ${client.user.id})`);
		log.info(
			`Serving ${client.guilds.cache.size} guild(s) and ${client.users.cache.size} user(s)`,
		);

		// Only one shard should close voice sessions left open by a restart.
		const shardIds = client.shard?.ids || [0];
		if (shardIds.includes(0)) {
			const closed = await closeStaleVoiceSessions(prisma).catch((err) => {
				log.warn(`Failed to close stale voice sessions: ${err.message}`);
				return 0;
			});
			if (closed) log.info(`Closed ${closed} stale voice session(s)`);
		}

		client.guilds.cache.forEach((guild) => {
			const shardId = client.shard?.ids?.[0] ?? 0;
			log.info(`Shard ${shardId} — Guild: ${guild.name}`);
		});

		// Put back any queue that still had songs when this shard last stopped.
		await restoreMusicSessions(client).catch((err) => {
			log.warn(`Failed to restore music sessions: ${err.message}`);
		});
	},
};
