"use strict";

const fs = require("fs");
const path = require("path");
const { getLogger } = require("../logger");

const log = getLogger("MusicSession");

// Fallback file when Prisma is not available, used by tests and local runs
// that have no DATABASE_URL. Production uses the MusicSession table.
const FILE_PATH = process.env.MUSIC_SESSION_FILE
	|| path.join(__dirname, "../../data/music-sessions.json");

const TRACK_FIELDS = [
	"title",
	"webpageUrl",
	"streamUrl",
	"duration",
	"source",
	"requestedBy",
	"direct",
	"thumbnail",
	"pending",
];

let prismaOverride = undefined;

function setPrisma(prisma) {
	prismaOverride = prisma;
}

function resolvePrisma() {
	if (prismaOverride !== undefined) return prismaOverride;
	if (!process.env.DATABASE_URL) return null;
	try {
		return require("../../prisma/client");
	} catch (err) {
		log.warn(`Prisma is unavailable for music sessions: ${err.message}`);
		return null;
	}
}

function canUsePrisma(prisma) {
	return Boolean(prisma?.musicSession);
}

/** Keep only the fields needed to list and replay a track after a restart. */
function serializeTrack(track) {
	if (!track || typeof track !== "object") return null;
	const out = {};
	for (const key of TRACK_FIELDS) {
		if (track[key] !== undefined) out[key] = track[key];
	}
	if (!out.title || !out.webpageUrl) return null;
	return out;
}

function deserializeTrack(raw) {
	return serializeTrack(raw);
}

function sessionHasSongs(session) {
	if (!session) return false;
	if (session.current) return true;
	return Array.isArray(session.upcoming) && session.upcoming.length > 0;
}

function normalizeSession(raw) {
	if (!raw || typeof raw !== "object") return null;
	const current = deserializeTrack(raw.current);
	const upcoming = Array.isArray(raw.upcoming)
		? raw.upcoming.map(deserializeTrack).filter(Boolean)
		: [];
	// A restart should never revive a session that has nothing left to play.
	if (!current && !upcoming.length) return null;
	return {
		guildId: String(raw.guildId || ""),
		voiceChannelId: raw.voiceChannelId ? String(raw.voiceChannelId) : null,
		textChannelId: raw.textChannelId ? String(raw.textChannelId) : null,
		volume: Number.isFinite(raw.volume) ? raw.volume : 80,
		speed: Number.isFinite(raw.speed) && raw.speed > 0 ? raw.speed : 1,
		loop: ["off", "track", "queue"].includes(raw.loop) ? raw.loop : "off",
		paused: Boolean(raw.paused),
		position: Number.isFinite(raw.position) && raw.position > 0 ? raw.position : 0,
		current,
		upcoming,
		queueLimit: Number.isInteger(raw.queueLimit) && raw.queueLimit > 0 ? raw.queueLimit : 100,
	};
}

function readFileStore() {
	try {
		const raw = JSON.parse(fs.readFileSync(FILE_PATH, "utf8"));
		return raw && typeof raw === "object" ? raw : {};
	} catch (err) {
		if (err.code !== "ENOENT") log.warn(`Could not read music sessions: ${err.message}`);
		return {};
	}
}

function writeFileStore(data) {
	fs.mkdirSync(path.dirname(FILE_PATH), { recursive: true });
	const tmp = `${FILE_PATH}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(data));
	fs.renameSync(tmp, FILE_PATH);
}

async function saveSession(session) {
	const normalized = normalizeSession(session);
	if (!normalized?.guildId) return null;
	const prisma = resolvePrisma();
	if (canUsePrisma(prisma)) {
		const data = {
			voiceChannelId: normalized.voiceChannelId || "",
			textChannelId: normalized.textChannelId,
			volume: normalized.volume,
			speed: normalized.speed,
			loop: normalized.loop,
			paused: normalized.paused,
			position: normalized.position,
			current: normalized.current,
			upcoming: normalized.upcoming,
			queueLimit: normalized.queueLimit,
		};
		await prisma.musicSession.upsert({
			where: { guildId: normalized.guildId },
			update: data,
			create: { guildId: normalized.guildId, ...data },
		});
		return normalized;
	}
	const store = readFileStore();
	store[normalized.guildId] = normalized;
	writeFileStore(store);
	return normalized;
}

async function deleteSession(guildId) {
	if (!guildId) return;
	const prisma = resolvePrisma();
	if (canUsePrisma(prisma)) {
		await prisma.musicSession.deleteMany({ where: { guildId } }).catch((err) => {
			log.warn(`Could not delete saved music session: ${err.message}`);
		});
		return;
	}
	const store = readFileStore();
	if (!store[guildId]) return;
	delete store[guildId];
	writeFileStore(store);
}

async function loadSession(guildId) {
	const prisma = resolvePrisma();
	if (canUsePrisma(prisma)) {
		const row = await prisma.musicSession.findUnique({ where: { guildId } }).catch(() => null);
		return normalizeSession(row);
	}
	return normalizeSession(readFileStore()[guildId]);
}

async function listSessions() {
	const prisma = resolvePrisma();
	if (canUsePrisma(prisma)) {
		const rows = await prisma.musicSession.findMany().catch((err) => {
			log.warn(`Could not list saved music sessions: ${err.message}`);
			return [];
		});
		return rows.map(normalizeSession).filter(Boolean);
	}
	return Object.values(readFileStore()).map(normalizeSession).filter(Boolean);
}

module.exports = {
	FILE_PATH,
	setPrisma,
	serializeTrack,
	deserializeTrack,
	sessionHasSongs,
	normalizeSession,
	saveSession,
	deleteSession,
	loadSession,
	listSessions,
};
