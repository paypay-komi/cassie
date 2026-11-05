const crypto = require("crypto");
const { getLogger } = require("./logger");
const { requireOwner } = require("./ownerGuard");

const log = getLogger("WebVisits");
const UNLOCK_TTL_MS = 30 * 60 * 1000;
const ALLOWED_RANGES = new Set([7, 30, 90]);

function getRetentionDays() {
	return Math.max(
		1,
		Number.parseInt(process.env.WEB_VISIT_RETENTION_DAYS || "30", 10) || 30,
	);
}

function isOwnerVisitsUnlocked(req) {
	const unlockedAt = Number(req.session?.ownerVisitsUnlockedAt || 0);
	if (!unlockedAt) return false;
	if (Date.now() - unlockedAt > UNLOCK_TTL_MS) {
		delete req.session.ownerVisitsUnlockedAt;
		return false;
	}
	return true;
}

function requireOwnerVisitsUnlocked(req) {
	const guard = requireOwner(req);
	if (!guard.ok) return { ok: false, status: 404, error: "not_found" };
	if (!isOwnerVisitsUnlocked(req)) {
		return { ok: false, status: 401, error: "locked" };
	}
	return { ok: true };
}

function safeEqual(input, expected) {
	const left = crypto.createHash("sha256").update(String(input)).digest();
	const right = crypto.createHash("sha256").update(String(expected)).digest();
	return crypto.timingSafeEqual(left, right);
}

function unlockOwnerVisits(req, password) {
	const expected = process.env.WEB_VISIT_PASSWORD;
	if (!expected) {
		log.warn("WEB_VISIT_PASSWORD is not configured");
		return { ok: false, status: 404, error: "not_found" };
	}
	if (!password || !safeEqual(password, expected)) {
		return { ok: false, status: 401, error: "invalid" };
	}
	req.session.ownerVisitsUnlockedAt = Date.now();
	return { ok: true };
}

function lockOwnerVisits(req) {
	delete req.session?.ownerVisitsUnlockedAt;
}

function fillDaily(rows, rangeDays) {
	const byDay = new Map(rows.map((row) => [row.day, row]));
	const today = new Date();
	const start = new Date(
		Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
	);
	const daily = [];

	for (let offset = rangeDays - 1; offset >= 0; offset -= 1) {
		const day = new Date(start);
		day.setUTCDate(start.getUTCDate() - offset);
		const key = day.toISOString().slice(0, 10);
		const row = byDay.get(key);
		daily.push({
			day: key,
			visits: row?.visits || 0,
			uniqueIps: row?.uniqueIps || 0,
		});
	}

	return daily;
}

async function getAnalytics(prisma, requestedDays) {
	const parsedDays = Number.parseInt(requestedDays, 10);
	const rangeDays = ALLOWED_RANGES.has(parsedDays) ? parsedDays : 30;
	const since = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);

	const [
		summaryRows,
		retentionRows,
		dailyRows,
		routeRows,
		browserRows,
		osRows,
		deviceRows,
		statusRows,
		countryRows,
		recent,
	] = await Promise.all([
		prisma.$queryRaw`
			SELECT
				COUNT(*)::int AS visits,
				COUNT(DISTINCT "ip")::int AS "uniqueIps",
				COUNT(DISTINCT "userId")::int AS "uniqueUsers",
				COUNT(*) FILTER (WHERE "isBot")::int AS bots,
				COUNT(*) FILTER (WHERE "statusCode" >= 400)::int AS errors,
				COALESCE(AVG("durationMs"), 0)::float AS "avgDurationMs"
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
		`,
		prisma.$queryRaw`
			WITH range_ips AS (
				SELECT DISTINCT "ip"
				FROM "WebVisit"
				WHERE "createdAt" >= ${since} AND "ip" IS NOT NULL
			),
			first_seen AS (
				SELECT "ip", MIN("createdAt") AS first_seen
				FROM "WebVisit"
				WHERE "ip" IN (SELECT "ip" FROM range_ips)
				GROUP BY "ip"
			)
			SELECT
				COUNT(*)::int AS visitors,
				COUNT(*) FILTER (WHERE first_seen >= ${since})::int AS "newVisitors",
				COUNT(*) FILTER (WHERE first_seen < ${since})::int AS "returningVisitors"
			FROM first_seen
		`,
		prisma.$queryRaw`
			SELECT
				to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day,
				COUNT(*)::int AS visits,
				COUNT(DISTINCT "ip")::int AS "uniqueIps"
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY 1
		`,
		prisma.$queryRaw`
			SELECT
				COALESCE(NULLIF("route", ''), "path") AS route,
				COUNT(*)::int AS visits,
				COUNT(DISTINCT "ip")::int AS "uniqueIps",
				COUNT(*) FILTER (WHERE "statusCode" >= 400)::int AS errors
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY visits DESC
			LIMIT 20
		`,
		prisma.$queryRaw`
			SELECT COALESCE(NULLIF("browser", ''), 'Unknown') AS label, COUNT(*)::int AS visits
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY visits DESC
			LIMIT 8
		`,
		prisma.$queryRaw`
			SELECT COALESCE(NULLIF("os", ''), 'Unknown') AS label, COUNT(*)::int AS visits
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY visits DESC
			LIMIT 8
		`,
		prisma.$queryRaw`
			SELECT COALESCE(NULLIF("deviceType", ''), 'unknown') AS label, COUNT(*)::int AS visits
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY visits DESC
			LIMIT 5
		`,
		prisma.$queryRaw`
			SELECT COALESCE("statusCode"::text, 'unknown') AS label, COUNT(*)::int AS visits
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY visits DESC
			LIMIT 8
		`,
		prisma.$queryRaw`
			SELECT COALESCE(NULLIF("country", ''), 'Unknown') AS label, COUNT(*)::int AS visits
			FROM "WebVisit"
			WHERE "createdAt" >= ${since}
			GROUP BY 1
			ORDER BY visits DESC
			LIMIT 8
		`,
		prisma.webVisit.findMany({
			where: { createdAt: { gte: since } },
			orderBy: { createdAt: "desc" },
			take: 100,
			select: {
				id: true,
				createdAt: true,
				ip: true,
				method: true,
				path: true,
				route: true,
				statusCode: true,
				durationMs: true,
				browser: true,
				browserVersion: true,
				os: true,
				deviceType: true,
				language: true,
				referer: true,
				country: true,
				isBot: true,
				userId: true,
			},
		}),
	]);

	const summaryRow = summaryRows[0] || {};
	const retentionRow = retentionRows[0] || {};
	const visitors = Number(retentionRow.visitors || 0);
	const returningVisitors = Number(retentionRow.returningVisitors || 0);

	return {
		generatedAt: new Date().toISOString(),
		rangeDays,
		retentionDays: getRetentionDays(),
		summary: {
			visits: Number(summaryRow.visits || 0),
			uniqueIps: Number(summaryRow.uniqueIps || 0),
			uniqueUsers: Number(summaryRow.uniqueUsers || 0),
			bots: Number(summaryRow.bots || 0),
			errors: Number(summaryRow.errors || 0),
			avgDurationMs: Math.round(Number(summaryRow.avgDurationMs || 0)),
			visitors,
			newVisitors: Number(retentionRow.newVisitors || 0),
			returningVisitors,
			retentionRate: visitors
				? Math.round((returningVisitors / visitors) * 1000) / 10
				: 0,
		},
		daily: fillDaily(dailyRows, rangeDays),
		routes: routeRows,
		browsers: browserRows,
		os: osRows,
		devices: deviceRows,
		statuses: statusRows,
		countries: countryRows,
		recent,
	};
}

module.exports = {
	getAnalytics,
	getRetentionDays,
	isOwnerVisitsUnlocked,
	requireOwnerVisitsUnlocked,
	unlockOwnerVisits,
	lockOwnerVisits,
};
