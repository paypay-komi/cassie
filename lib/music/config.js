"use strict";

const { MAX_QUEUE } = require("./queue");

// Defaults match the original fixed music behaviour.
const MUSIC_DEFAULTS = Object.freeze({
	defaultVolume: 80,
	defaultLoop: "off",
	maxQueue: MAX_QUEUE,
	idleLeaveSec: 60,
	emptyLeaveSec: 30,
	announceTracks: true,
	djRoleId: null,
});

const LOOP_MODES = ["off", "track", "queue"];

async function loadMusicConfig(prisma, guildId) {
	if (!prisma?.musicConfig) return { ...MUSIC_DEFAULTS };
	const row = await prisma.musicConfig.findUnique({ where: { guildId } }).catch(() => null);
	const config = { ...MUSIC_DEFAULTS };
	if (row) for (const key of Object.keys(MUSIC_DEFAULTS)) config[key] = row[key] ?? MUSIC_DEFAULTS[key];
	return config;
}

async function saveMusicConfig(prisma, guildId, data) {
	return prisma.musicConfig.upsert({
		where: { guildId },
		update: data,
		create: { guildId, ...data },
	});
}

module.exports = { MUSIC_DEFAULTS, LOOP_MODES, loadMusicConfig, saveMusicConfig };
