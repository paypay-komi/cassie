const MAX_DAYS = 30;
const DEFAULT_DAYS = 7;

function startOfUtcDay(date) {
	const d = new Date(date);
	return new Date(
		Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
	);
}

function dayKey(date) {
	return startOfUtcDay(date).toISOString().slice(0, 10);
}

function normalizeDays(value) {
	const n = Number(value);
	if (!Number.isFinite(n)) return DEFAULT_DAYS;
	return Math.min(MAX_DAYS, Math.max(1, Math.floor(n)));
}

async function incrementHourly(prisma, guildId, at, field) {
	const day = startOfUtcDay(at);
	const hour = at.getUTCHours();
	await prisma.guildActivityHourly.upsert({
		where: { guildId_day_hour: { guildId, day, hour } },
		create: { guildId, day, hour, [field]: 1 },
		update: { [field]: { increment: 1 } },
	});
}

async function recordMessageActivity(prisma, guildId, channelId, at = new Date()) {
	if (!channelId) return;
	await Promise.all([
		incrementHourly(prisma, guildId, at, "messages"),
		prisma.guildActivityChannel.upsert({
			where: { guildId_channelId: { guildId, channelId } },
			create: { guildId, channelId, messages: 1 },
			update: { messages: { increment: 1 } },
		}),
	]);
}

function hourParts(at) {
	return { day: startOfUtcDay(at), hour: at.getUTCHours() };
}

async function recordMessageForUser(
	prisma,
	guildId,
	userId,
	channelId,
	at = new Date(),
) {
	if (!channelId || !userId) return;
	const { day, hour } = hourParts(at);
	await Promise.all([
		incrementHourly(prisma, guildId, at, "messages"),
		prisma.guildActivityChannel.upsert({
			where: { guildId_channelId: { guildId, channelId } },
			create: { guildId, channelId, messages: 1 },
			update: { messages: { increment: 1 } },
		}),
		prisma.guildActivityUserChannel.upsert({
			where: {
				guildId_userId_channelId: { guildId, userId, channelId },
			},
			create: { guildId, userId, channelId, messages: 1 },
			update: { messages: { increment: 1 } },
		}),
		prisma.guildActivityChannelHourly.upsert({
			where: {
				guildId_channelId_day_hour: { guildId, channelId, day, hour },
			},
			create: { guildId, channelId, day, hour, messages: 1 },
			update: { messages: { increment: 1 } },
		}),
		prisma.guildActivityUserHourly.upsert({
			where: {
				guildId_userId_day_hour: { guildId, userId, day, hour },
			},
			create: { guildId, userId, day, hour, messages: 1 },
			update: { messages: { increment: 1 } },
		}),
	]);
}

async function recordVoiceActivity(
	prisma,
	guildId,
	userId,
	channelId,
	startedAt,
	seconds,
) {
	if (!Number.isFinite(seconds) || seconds <= 0) return;
	const amount = Math.floor(seconds);
	const day = startOfUtcDay(startedAt);
	const hour = startedAt.getUTCHours();
	const ops = [
		prisma.guildActivityHourly.upsert({
			where: { guildId_day_hour: { guildId, day, hour } },
			create: { guildId, day, hour, voiceSeconds: amount },
			update: { voiceSeconds: { increment: amount } },
		}),
	];
	if (channelId) {
		ops.push(
			prisma.guildActivityChannel.upsert({
				where: { guildId_channelId: { guildId, channelId } },
				create: { guildId, channelId, voiceSeconds: amount },
				update: { voiceSeconds: { increment: amount } },
			}),
			prisma.guildActivityChannelHourly.upsert({
				where: {
					guildId_channelId_day_hour: {
						guildId,
						channelId,
						day,
						hour,
					},
				},
				create: { guildId, channelId, day, hour, voiceSeconds: amount },
				update: { voiceSeconds: { increment: amount } },
			}),
		);
		if (userId) {
			ops.push(
				prisma.guildActivityUserChannel.upsert({
					where: {
						guildId_userId_channelId: {
							guildId,
							userId,
							channelId,
						},
					},
					create: { guildId, userId, channelId, voiceSeconds: amount },
					update: { voiceSeconds: { increment: amount } },
				}),
				prisma.guildActivityUserHourly.upsert({
					where: {
						guildId_userId_day_hour: { guildId, userId, day, hour },
					},
					create: { guildId, userId, day, hour, voiceSeconds: amount },
					update: { voiceSeconds: { increment: amount } },
				}),
			);
		}
	}
	await Promise.all(ops);
}

function emptyGrid(days) {
	const today = startOfUtcDay(new Date());
	const start = new Date(today);
	start.setUTCDate(start.getUTCDate() - (days - 1));
	const rows = [];
	for (let i = 0; i < days; i++) {
		const day = new Date(start);
		day.setUTCDate(day.getUTCDate() + i);
		rows.push({
			day: dayKey(day),
			hours: Array.from({ length: 24 }, () => ({
				messages: 0,
				voiceSeconds: 0,
			})),
		});
	}
	return { start, rows };
}

async function getActivitySummary(prisma, guildId, daysInput) {
	const days = normalizeDays(daysInput);
	const { start, rows } = emptyGrid(days);
	const byDay = new Map(rows.map((row) => [row.day, row]));

	const buckets = await prisma.guildActivityHourly.findMany({
		where: { guildId, day: { gte: start } },
		orderBy: [{ day: "asc" }, { hour: "asc" }],
	});

	let totalMessages = 0;
	let totalVoiceSeconds = 0;
	const hourTotals = Array.from({ length: 24 }, () => ({
		messages: 0,
		voiceSeconds: 0,
	}));

	for (const bucket of buckets) {
		const key = dayKey(bucket.day);
		const row = byDay.get(key);
		const messages = bucket.messages || 0;
		const voiceSeconds = bucket.voiceSeconds || 0;
		totalMessages += messages;
		totalVoiceSeconds += voiceSeconds;
		if (bucket.hour >= 0 && bucket.hour < 24) {
			hourTotals[bucket.hour].messages += messages;
			hourTotals[bucket.hour].voiceSeconds += voiceSeconds;
		}
		if (row && bucket.hour >= 0 && bucket.hour < 24) {
			row.hours[bucket.hour] = { messages, voiceSeconds };
		}
	}

	const members = await prisma.guildMemberActivity.findMany({
		where: { guildId },
		orderBy: { messageCount: "desc" },
		take: 10,
	});
	const voiceMembers = await prisma.guildMemberActivity.findMany({
		where: { guildId, voiceSeconds: { gt: 0 } },
		orderBy: { voiceSeconds: "desc" },
		take: 10,
	});

	return {
		days,
		start: start.toISOString(),
		rows,
		hourTotals,
		totalMessages,
		totalVoiceSeconds,
		topMessages: members.map((m) => ({
			userId: m.userId,
			messages: m.messageCount,
			voiceSeconds: m.voiceSeconds,
		})),
		topVoice: voiceMembers.map((m) => ({
			userId: m.userId,
			messages: m.messageCount,
			voiceSeconds: m.voiceSeconds,
		})),
	};
}

const KIND_FIELD = {
	messages: "messages",
	voice: "voiceSeconds",
	voiceSeconds: "voiceSeconds",
};

function normalizeKind(kind) {
	return KIND_FIELD[kind] || "messages";
}

async function getChannelBreakdown(
	prisma,
	guildId,
	{ userId = null, kind = "messages" } = {},
) {
	const field = normalizeKind(kind);
	const rows = userId
		? await prisma.guildActivityUserChannel.findMany({
				where: { guildId, userId },
				orderBy: { [field]: "desc" },
			})
		: await prisma.guildActivityChannel.findMany({
				where: { guildId },
				orderBy: { [field]: "desc" },
			});
	return rows
		.filter((row) => row[field] > 0)
		.map((row) => ({
			channelId: row.channelId,
			messages: row.messages,
			voiceSeconds: row.voiceSeconds,
		}));
}

async function getUserBreakdown(
	prisma,
	guildId,
	{ channelId = null, kind = "messages" } = {},
) {
	const field = normalizeKind(kind);
	const rows = channelId
		? await prisma.guildActivityUserChannel.findMany({
				where: { guildId, channelId },
				orderBy: { [field]: "desc" },
			})
		: await prisma.guildMemberActivity.findMany({
				where: { guildId },
				orderBy: { [field]: "desc" },
			});
	return rows
		.filter((row) => row[field] > 0)
		.map((row) => ({
			userId: row.userId,
			messages: row.messages ?? row.messageCount ?? 0,
			voiceSeconds: row.voiceSeconds ?? 0,
		}));
}

async function getUserChannelStat(prisma, guildId, userId, channelId) {
	return prisma.guildActivityUserChannel.findUnique({
		where: { guildId_userId_channelId: { guildId, userId, channelId } },
	});
}

async function startVoiceSessionRecord(
	prisma,
	guildId,
	userId,
	channelId,
	at = new Date(),
) {
	return prisma.guildVoiceSession.create({
		data: { guildId, userId, channelId, startedAt: at },
	});
}

async function endVoiceSessionRecord(
	prisma,
	guildId,
	userId,
	at = new Date(),
) {
	const open = await prisma.guildVoiceSession.findFirst({
		where: { guildId, userId, endedAt: null },
		orderBy: { startedAt: "desc" },
	});
	if (!open) return null;
	const seconds = Math.max(
		0,
		Math.floor((at.getTime() - new Date(open.startedAt).getTime()) / 1000),
	);
	return prisma.guildVoiceSession.update({
		where: { id: open.id },
		data: { endedAt: at, seconds },
	});
}

async function getLiveVoiceSessions(prisma, guildId) {
	return prisma.guildVoiceSession.findMany({
		where: { guildId, endedAt: null },
		orderBy: { startedAt: "asc" },
	});
}

async function getRecentVoiceSessions(
	prisma,
	guildId,
	{ userId = null, limit = 10 } = {},
) {
	return prisma.guildVoiceSession.findMany({
		where: {
			guildId,
			endedAt: { not: null },
			...(userId ? { userId } : {}),
		},
		orderBy: { endedAt: "desc" },
		take: Math.min(50, Math.max(1, Number(limit) || 10)),
	});
}

async function closeStaleVoiceSessions(prisma, at = new Date()) {
	const open = await prisma.guildVoiceSession.findMany({
		where: { endedAt: null },
	});
	if (!open.length) return 0;
	for (const session of open) {
		const seconds = Math.max(
			0,
			Math.floor(
				(at.getTime() - new Date(session.startedAt).getTime()) / 1000,
			),
		);
		await prisma.guildVoiceSession.update({
			where: { id: session.id },
			data: { endedAt: at, seconds },
		});
	}
	await prisma.guildMemberActivity.updateMany({
		where: { voiceJoinedAt: { not: null } },
		data: { voiceJoinedAt: null, voiceChannelId: null },
	});
	return open.length;
}

const RANGE_CONFIG = {
	"24h": { hours: 24, grain: "hour" },
	"7d": { hours: 24 * 7, grain: "hour" },
	"14d": { hours: 24 * 14, grain: "hour" },
	"30d": { hours: 24 * 30, grain: "day" },
	"90d": { hours: 24 * 90, grain: "day" },
	"12w": { hours: 24 * 7 * 12, grain: "week" },
};

function normalizeRange(range) {
	return RANGE_CONFIG[range] ? range : "7d";
}

function startOfUtcWeek(date) {
	const d = startOfUtcDay(date);
	const day = d.getUTCDay();
	const diff = (day + 6) % 7; // Monday = 0
	d.setUTCDate(d.getUTCDate() - diff);
	return d;
}

function pointKey(day, hour, grain) {
	if (grain === "hour") return `${dayKey(day)}T${String(hour).padStart(2, "0")}`;
	if (grain === "week") return dayKey(startOfUtcWeek(day));
	return dayKey(day);
}

function pointTimestamp(key, grain) {
	if (grain === "hour") return `${key}:00:00.000Z`;
	return `${key}T00:00:00.000Z`;
}

function bucketLabel(timestamp, grain) {
	const d = new Date(timestamp);
	if (grain === "hour") {
		return `${String(d.getUTCHours()).padStart(2, "0")}:00`;
	}
	return d.toISOString().slice(5, 10);
}

async function getActivitySeries(
	prisma,
	guildId,
	{ range = "7d", channelId = null, userId = null } = {},
) {
	const config = RANGE_CONFIG[normalizeRange(range)];
	const end = new Date();
	const start = new Date(end.getTime() - config.hours * 3600 * 1000);

	let buckets;
	if (userId) {
		buckets = await prisma.guildActivityUserHourly.findMany({
			where: { guildId, userId, day: { gte: start } },
		});
	} else if (channelId) {
		buckets = await prisma.guildActivityChannelHourly.findMany({
			where: { guildId, channelId, day: { gte: start } },
		});
	} else {
		buckets = await prisma.guildActivityHourly.findMany({
			where: { guildId, day: { gte: start } },
		});
	}

	const totals = new Map();
	for (const bucket of buckets) {
		const key = pointKey(bucket.day, bucket.hour, config.grain);
		const current = totals.get(key) || { messages: 0, voiceSeconds: 0 };
		current.messages += bucket.messages || 0;
		current.voiceSeconds += bucket.voiceSeconds || 0;
		totals.set(key, current);
	}

	// Build a continuous timeline with zero-filled gaps.
	const points = [];
	if (config.grain === "hour") {
		const cursor = new Date(
			Date.UTC(
				start.getUTCFullYear(),
				start.getUTCMonth(),
				start.getUTCDate(),
				start.getUTCHours(),
			),
		);
		const endHour = new Date(
			Date.UTC(
				end.getUTCFullYear(),
				end.getUTCMonth(),
				end.getUTCDate(),
				end.getUTCHours(),
			),
		);
		for (let t = cursor; t <= endHour; t = new Date(t.getTime() + 3600 * 1000)) {
			const key = `${dayKey(t)}T${String(t.getUTCHours()).padStart(2, "0")}`;
			const value = totals.get(key) || { messages: 0, voiceSeconds: 0 };
			points.push({
				timestamp: pointTimestamp(key, "hour"),
				label: bucketLabel(pointTimestamp(key, "hour"), "hour"),
				...value,
			});
		}
	} else if (config.grain === "week") {
		let cursor = startOfUtcWeek(start);
		const lastWeek = startOfUtcWeek(end);
		for (; cursor <= lastWeek; cursor = new Date(cursor.getTime() + 7 * 86400000)) {
			const key = dayKey(cursor);
			const value = totals.get(key) || { messages: 0, voiceSeconds: 0 };
			points.push({
				timestamp: pointTimestamp(key, "week"),
				label: bucketLabel(pointTimestamp(key, "week"), "week"),
				...value,
			});
		}
	} else {
		let cursor = startOfUtcDay(start);
		const lastDay = startOfUtcDay(end);
		for (; cursor <= lastDay; cursor = new Date(cursor.getTime() + 86400000)) {
			const key = dayKey(cursor);
			const value = totals.get(key) || { messages: 0, voiceSeconds: 0 };
			points.push({
				timestamp: pointTimestamp(key, "day"),
				label: bucketLabel(pointTimestamp(key, "day"), "day"),
				...value,
			});
		}
	}

	return {
		range: normalizeRange(range),
		granularity: config.grain,
		channelId,
		userId,
		points,
	};
}

function bar(value, max, width = 12) {
	if (!max || max <= 0 || value <= 0) return "";
	const filled = Math.max(1, Math.round((value / max) * width));
	return "\u2588".repeat(Math.min(width, filled));
}

function formatDuration(seconds) {
	const total = Math.max(0, Math.floor(seconds || 0));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	if (hours) return `${hours}h ${minutes}m`;
	if (minutes) return `${minutes}m`;
	return `${total}s`;
}

module.exports = {
	MAX_DAYS,
	DEFAULT_DAYS,
	startOfUtcDay,
	dayKey,
	normalizeDays,
	recordMessageActivity,
	recordMessageForUser,
	recordVoiceActivity,
	getActivitySummary,
	getActivitySeries,
	normalizeRange,
	getChannelBreakdown,
	getUserBreakdown,
	getUserChannelStat,
	startVoiceSessionRecord,
	endVoiceSessionRecord,
	getLiveVoiceSessions,
	getRecentVoiceSessions,
	closeStaleVoiceSessions,
	bar,
	formatDuration,
};
