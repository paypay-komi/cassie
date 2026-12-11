// Shared aggregate numbers for the public landing page and /api/stats.
const eventMetrics = require("./eventMetrics");
const { isGameCommand, summarizeFeatures } = require("./featureStats");
const { getLogger } = require("./logger");

const log = getLogger("SiteStats");
const DB_CACHE_MS = 30 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const EMPTY_DB_STATS = {
	commands: 0,
	users: 0,
	messages: 0,
	visits: 0,
	events: 0,
	automodRoles: 0,
	automodFilters: 0,
	moderationCases: 0,
	tickets: 0,
	daysOnline: 0,
	commandsToday: 0,
	messagesToday: 0,
	uniqueMembers: 0,
	mostUsedCommand: "—",
	mostPopularFeature: "—",
	gamesPlayed: 0,
	ideasSubmitted: 0,
	automodDetections: 0,
	remindersDelivered: 0,
	peakServers: 0,
	peakMembers: 0,
	commandsPerDay: 0,
	returningUsers: 0,
	lastRestart: "unknown",
};
let dbCache = { at: 0, data: null };
let lastClientCounts = { guilds: 0, members: 0, channels: 0 };

async function safe(promise, fallback = 0) {
	try {
		const value = await promise;
		return value === undefined ? fallback : value;
	} catch {
		return fallback;
	}
}

function parseDate(value) {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

function formatAgo(date) {
	const at = parseDate(date);
	if (!at) return "unknown";
	const ms = Date.now() - at.getTime();
	if (!Number.isFinite(ms) || ms < 60 * 1000) return "just now";
	const mins = Math.floor(ms / (60 * 1000));
	if (mins < 60) return `${mins}m ago`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	return `${days}d ago`;
}

function getLastRestartAt(client) {
	if (client?.readyAt instanceof Date) return client.readyAt;
	const managerStart = Number(process.env.MANAGER_START_TIME);
	if (Number.isFinite(managerStart) && managerStart > 0) {
		return new Date(managerStart);
	}
	return null;
}

async function getAutomodRoleCount(prisma) {
	if (!prisma?.$queryRaw) return 0;
	const rows = await prisma.$queryRaw`
		SELECT COUNT(DISTINCT role_id)::int AS count
		FROM (
			SELECT "roleId" AS role_id FROM "AutomodRoleOverride"
			UNION
			SELECT "targetId" AS role_id FROM "AutomodExemption" WHERE "targetType" = 'role'
			UNION
			SELECT "targetId" AS role_id FROM "AutomodInactivityExemption" WHERE "targetType" = 'role'
			UNION
			SELECT unnest("protectedRoleIds") AS role_id FROM "AutomodFilter"
			UNION
			SELECT unnest("allowedRoleIds") AS role_id FROM "AutomodFilter"
			UNION
			SELECT "offenderRoleId" AS role_id FROM "AutomodFilter" WHERE "offenderRoleId" IS NOT NULL
			UNION
			SELECT "notifyRoleId" AS role_id FROM "AutomodFilter" WHERE "notifyRoleId" IS NOT NULL
		) roles
	`;
	return Number(rows?.[0]?.count || 0);
}

async function getCommandsToday(prisma) {
	if (!prisma?.$queryRaw) return 0;
	const rows = await prisma.$queryRaw`
		SELECT COALESCE(SUM(commands), 0)::int AS count
		FROM "CommandActivityHourly"
		WHERE (day + make_interval(hours => hour)) >= (now() AT TIME ZONE 'UTC') - interval '24 hours'
	`;
	return Number(rows?.[0]?.count || 0);
}

async function getMessagesToday(prisma) {
	if (!prisma?.$queryRaw) return 0;
	const rows = await prisma.$queryRaw`
		SELECT COALESCE(SUM(messages), 0)::int AS count
		FROM "GuildActivityHourly"
		WHERE (day + make_interval(hours => hour)) >= (now() AT TIME ZONE 'UTC') - interval '24 hours'
	`;
	return Number(rows?.[0]?.count || 0);
}

async function getUniqueMembers(prisma) {
	if (!prisma?.$queryRaw) return 0;
	const rows = await prisma.$queryRaw`
		SELECT COUNT(DISTINCT "userId")::int AS count
		FROM "GuildMemberActivity"
	`;
	return Number(rows?.[0]?.count || 0);
}

async function getReturningUsers(prisma) {
	if (!prisma?.$queryRaw) return 0;
	const rows = await prisma.$queryRaw`
		SELECT COUNT(*)::int AS count
		FROM (
			SELECT "userId"
			FROM "UserGlobalCommandStats"
			GROUP BY "userId"
			HAVING SUM(count) > 1
		) returning_users
	`;
	return Number(rows?.[0]?.count || 0);
}

function readClientCounts(client) {
	const guildCache = client?.guilds?.cache;
	const guilds = Number(guildCache?.size || 0);
	const members =
		typeof guildCache?.reduce === "function"
			? Number(
					guildCache.reduce(
						(sum, guild) => sum + (guild.memberCount ?? 0),
						0,
					),
				)
			: 0;
	const channels = Number(client?.channels?.cache?.size || 0);
	const ready =
		typeof client?.isReady === "function" ? client.isReady() : true;
	const previous = lastClientCounts;
	const pick = (live, old) => (live > 0 || ready ? live : old || 0);

	const counts = {
		guilds: pick(guilds, previous.guilds),
		members: pick(members, previous.members),
		channels: pick(channels, previous.channels),
	};

	if (guilds > 0 || members > 0 || channels > 0) {
		lastClientCounts = { guilds, members, channels };
	}

	return counts;
}

async function buildDbStats(client) {
	const prisma = client?.db?.prisma;

	const [
		commands,
		users,
		messagesRow,
		visits,
		globalRow,
		automodRoles,
		automodFilters,
		moderationCases,
		tickets,
		ideaRow,
		commandRows,
		ideasSubmitted,
		commandsToday,
		messagesToday,
		uniqueMembers,
		returningUsers,
	] = await Promise.all([
		safe(client?.db?.stats?.getTotalExecutions?.(), 0),
		safe(client?.db?.stats?.getTotalUsers?.(), 0),
		safe(
			prisma?.guildMemberActivity?.aggregate?.({
				_sum: { messageCount: true },
			}),
			null,
		),
		safe(prisma?.webVisit?.count?.({ where: { isBot: false } }), 0),
		safe(
			prisma?.globalStats?.findUnique?.({
				where: { id: "global" },
				select: {
					events: true,
					automodDetections: true,
					remindersDelivered: true,
					peakServers: true,
					peakMembers: true,
				},
			}),
			null,
		),
		safe(getAutomodRoleCount(prisma), 0),
		safe(
			prisma?.automodFilter?.count?.({ where: { enabled: true } }),
			0,
		),
		safe(prisma?.moderationCase?.count?.(), 0),
		safe(prisma?.ticket?.count?.(), 0),
		safe(
			prisma?.idea?.aggregate?.({ _min: { createdAt: true } }),
			null,
		),
		safe(
			prisma?.globalCommandStats?.findMany?.({
				select: { commandName: true, count: true },
			}),
			[],
		),
		safe(prisma?.idea?.count?.(), 0),
		safe(getCommandsToday(prisma), 0),
		safe(getMessagesToday(prisma), 0),
		safe(getUniqueMembers(prisma), 0),
		safe(getReturningUsers(prisma), 0),
	]);

	const messages = Number(messagesRow?._sum?.messageCount || 0);
	const firstIdea = ideaRow?._min?.createdAt || null;
	const launchAt =
		parseDate(process.env.BOT_LAUNCH_DATE) ||
		parseDate(firstIdea) ||
		parseDate(client?.user?.createdAt) ||
		new Date();
	const daysOnline = Math.max(
		0,
		Math.floor((Date.now() - launchAt.getTime()) / DAY_MS),
	);
	const totalCommands = Number(commands || 0);
	const topCommand = [...commandRows].sort(
		(a, b) => Number(b.count || 0) - Number(a.count || 0),
	)[0];
	const gamesPlayed = commandRows.reduce(
		(sum, row) =>
			sum + (isGameCommand(row.commandName) ? Number(row.count || 0) : 0),
		0,
	);
	const mostPopularFeature = summarizeFeatures(commandRows)[0]?.name || "—";

	return {
		commands: totalCommands,
		users: Number(users || 0),
		messages: Number(messages || 0),
		visits: Number(visits || 0),
		events: Number(globalRow?.events || 0),
		automodRoles: Number(automodRoles || 0),
		automodFilters: Number(automodFilters || 0),
		moderationCases: Number(moderationCases || 0),
		tickets: Number(tickets || 0),
		daysOnline,
		commandsToday: Number(commandsToday || 0),
		messagesToday: Number(messagesToday || 0),
		uniqueMembers: Number(uniqueMembers || 0),
		mostUsedCommand: topCommand ? `c.${topCommand.commandName}` : "—",
		mostPopularFeature,
		gamesPlayed,
		ideasSubmitted: Number(ideasSubmitted || 0),
		automodDetections: Number(globalRow?.automodDetections || 0),
		remindersDelivered: Number(globalRow?.remindersDelivered || 0),
		peakServers: Number(globalRow?.peakServers || 0),
		peakMembers: Number(globalRow?.peakMembers || 0),
		commandsPerDay:
			daysOnline > 0 ? Math.round(totalCommands / daysOnline) : totalCommands,
		returningUsers: Number(returningUsers || 0),
		lastRestart: formatAgo(getLastRestartAt(client)),
	};
}

async function getDbStats(client, fresh) {
	if (!fresh && dbCache.data && Date.now() - dbCache.at < DB_CACHE_MS) {
		return dbCache.data;
	}
	const data = await buildDbStats(client);
	dbCache = { at: Date.now(), data };
	return data;
}

async function recordPeaks(client, dbStats, clientCounts) {
	const peakServers = Math.max(
		Number(dbStats.peakServers || 0),
		Number(clientCounts.guilds || 0),
	);
	const peakMembers = Math.max(
		Number(dbStats.peakMembers || 0),
		Number(clientCounts.members || 0),
	);
	if (
		peakServers > Number(dbStats.peakServers || 0) ||
		peakMembers > Number(dbStats.peakMembers || 0)
	) {
		await safe(
			client?.db?.stats?.recordPeaks?.(peakServers, peakMembers),
			null,
		);
	}
	return { peakServers, peakMembers };
}

async function getSiteStats(client, { fresh = false } = {}) {
	await eventMetrics.flush().catch(() => {});
	const clientCounts = readClientCounts(client);

	try {
		const dbStats = await getDbStats(client, fresh);
		const peaks = await recordPeaks(client, dbStats, clientCounts);
		return {
			ok: true,
			...clientCounts,
			...dbStats,
			...peaks,
			generatedAt: new Date().toISOString(),
		};
	} catch (err) {
		log.warn(`Could not build site stats: ${err.message}`);
		return {
			ok: true,
			...clientCounts,
			...(dbCache.data || EMPTY_DB_STATS),
			generatedAt: new Date().toISOString(),
		};
	}
}

module.exports = { getSiteStats };
