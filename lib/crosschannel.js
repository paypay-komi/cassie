// AI-assisted: shared defaults and pure tracker logic for the crosschannel automod filter.
const automod = require("./automod");

const FILTER_TYPE = "crosschannel";
const DEFAULTS = Object.freeze({
	enabled: false,
	threshold: 3,
	window: 4,
	punishment: "timeout",
	punishmentDuration: 30,
	punishments: ["timeout"],
	punishmentsOverride: true,
	deleteMessage: true,
	offenderRoleId: null,
	logAttachments: true,
});
const VALID_PUNISHMENTS = Object.freeze(["delete", "warn", "timeout", "kick", "ban"]);

function clampInt(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function normalizePunishment(value, fallback = DEFAULTS.punishment) {
	const normalized = String(value || "").toLowerCase();
	return VALID_PUNISHMENTS.includes(normalized) ? normalized : fallback;
}

function defaultsForCreate(overrides = {}) {
	const result = { ...DEFAULTS };
	for (const key of Object.keys(DEFAULTS)) {
		if (overrides[key] !== undefined) result[key] = overrides[key];
	}

	if (overrides.punishments === undefined && overrides.punishment !== undefined) {
		result.punishments =
			overrides.punishment === "delete" ? [] : [overrides.punishment];
	}
	result.punishments = automod.normalizeActions(result.punishments);
	result.punishmentsOverride = true;
	if (overrides.deleteMessage !== undefined) {
		result.deleteMessage = Boolean(overrides.deleteMessage);
	}
	result.punishment =
		automod.legacyPunishment(result.punishments, result.deleteMessage) ||
		"delete";
	result.threshold = clampInt(result.threshold, DEFAULTS.threshold, 1, 50);
	result.window = clampInt(result.window, DEFAULTS.window, 1, 300);
	result.punishmentDuration =
		result.punishmentDuration === null
			? null
			: clampInt(
					result.punishmentDuration,
					DEFAULTS.punishmentDuration,
					1,
					2419200,
				);
	result.offenderRoleId = result.offenderRoleId || null;
	result.logAttachments = result.logAttachments !== false;
	return result;
}

async function ensureCrosschannelFilter(prisma, guildId, overrides = {}) {
	const create = {
		configId: guildId,
		type: FILTER_TYPE,
		...defaultsForCreate(overrides),
	};
	const update = {};
	for (const key of Object.keys(DEFAULTS)) {
		if (overrides[key] !== undefined) update[key] = create[key];
	}
	if (overrides.punishment !== undefined && overrides.punishments === undefined) {
		const punishment = normalizePunishment(overrides.punishment);
		update.punishment = punishment;
		update.punishments = punishment === "delete" ? [] : [punishment];
		update.punishmentsOverride = true;
		if (punishment === "delete") update.deleteMessage = true;
	} else if (overrides.punishments !== undefined) {
		update.punishments = create.punishments;
		update.punishment = create.punishment;
		update.punishmentsOverride = true;
	}

	return prisma.automodFilter.upsert({
		where: { configId_type: { configId: guildId, type: FILTER_TYPE } },
		create,
		update,
	});
}

async function setCrosschannelEnabled(prisma, guildId, enabled) {
	const filter = await ensureCrosschannelFilter(prisma, guildId, { enabled });
	if (enabled) {
		await prisma.automodConfig.upsert({
			where: { guildId },
			create: { guildId, enabled: true },
			update: { enabled: true },
		});
	}
	return filter;
}

function getSettings(filter, cfg = null) {
	let punishments = automod.getEffectiveActions(cfg, filter);
	if (!punishments.length && !filter && !cfg) {
		punishments = [DEFAULTS.punishment];
	}
	const deleteMessage = automod.getEffectiveDeleteMessage(cfg, filter);
	const duration = automod.getEffectiveDuration(cfg, filter);
	return {
		threshold: clampInt(filter?.threshold, DEFAULTS.threshold, 1, 50),
		window: clampInt(filter?.window, DEFAULTS.window, 1, 300),
		punishments,
		punishment:
			punishments[0] || (deleteMessage ? "delete" : null),
		punishmentDuration: duration > 0 ? Math.min(duration, 2419200) : 0,
		deleteMessage,
		offenderRoleId: filter?.offenderRoleId || null,
		logAttachments: filter?.logAttachments !== false,
	};
}

function makeEntry(messageId, channelId, now) {
	return {
		last: now,
		lastSeen: now,
		heatlvl: 1,
		lastChannel: channelId,
		messages: [{ channelId, messageId }],
		punished: false,
	};
}

function advanceTracker(entry, tracked, settings, now = Date.now()) {
	if (!entry) {
		return {
			entry: makeEntry(tracked.messageId, tracked.channelId, now),
			triggered: false,
			alreadyPunished: false,
			messages: null,
		};
	}

	if (entry.lastChannel === tracked.channelId) {
		entry.lastSeen = now;
		return { entry, triggered: false, alreadyPunished: false, messages: null };
	}

	if (now - entry.last > settings.window * 1000) {
		return {
			entry: makeEntry(tracked.messageId, tracked.channelId, now),
			triggered: false,
			alreadyPunished: false,
			messages: null,
		};
	}

	const heatlvl = entry.heatlvl + 1;
	const messages = [
		...entry.messages,
		{ channelId: tracked.channelId, messageId: tracked.messageId },
	];
	const triggered = heatlvl > settings.threshold;
	const alreadyPunished = Boolean(entry.punished);

	return {
		entry: {
			last: now,
			lastSeen: now,
			heatlvl,
			lastChannel: tracked.channelId,
			messages: triggered ? [] : messages,
			punished: triggered ? true : entry.punished,
		},
		triggered,
		alreadyPunished,
		messages: triggered ? messages : null,
	};
}

function pruneTracker(map, now = Date.now(), staleMs = 15 * 60 * 1000) {
	let removed = 0;
	for (const [key, data] of map) {
		if ((data.lastSeen ?? data.last) < now - staleMs) {
			map.delete(key);
			removed++;
		}
	}
	return removed;
}

module.exports = {
	FILTER_TYPE,
	DEFAULTS,
	VALID_PUNISHMENTS,
	clampInt,
	normalizePunishment,
	defaultsForCreate,
	ensureCrosschannelFilter,
	setCrosschannelEnabled,
	getSettings,
	makeEntry,
	advanceTracker,
	pruneTracker,
};
