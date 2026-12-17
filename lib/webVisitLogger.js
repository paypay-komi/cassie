const { getLogger } = require("./logger");

const log = getLogger("WebVisits");

const BOT_RE =
	/bot|crawler|spider|slurp|facebookexternalhit|discordbot|embedly|quora link preview|pinterest|vkshare|w3c_validator|headless|curl|wget|python-requests|python-urllib|go-http-client|okhttp|java\/|axios|node-fetch|undici|postmanruntime|insomnia/i;

const STATIC_EXT_RE =
	/\.(?:css|js|mjs|cjs|map|png|jpe?g|gif|webp|avif|svg|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|mov|mp3|wav|ogg|pdf|zip|txt)$/i;

function clean(value, max = 512) {
	if (value === undefined || value === null) return null;
	const text = String(value).replace(/[\u0000-\u001f\u007f]/g, "").trim();
	return text ? text.slice(0, max) : null;
}

function getClientIp(req) {
	const raw =
		req.ip ||
		req.socket?.remoteAddress ||
		req.headers["x-forwarded-for"]?.split(",")[0] ||
		req.headers["x-real-ip"] ||
		"";
	const first = String(raw).split(",")[0].trim();
	if (!first) return null;
	return first.replace(/^::ffff:/, "").slice(0, 64);
}

function getCountry(req) {
	const candidates = [
		req.headers["cf-ipcountry"],
		req.headers["x-vercel-ip-country"],
		req.headers["x-country-code"],
		req.headers["x-geo-country"],
	];
	for (const value of candidates) {
		const country = clean(value, 2)?.toUpperCase();
		if (country && /^[A-Z]{2}$/.test(country)) return country;
	}
	return null;
}

function parseBrowser(ua, clientHints) {
	const source = ua || "";
	const checks = [
		["Edge", /Edg(?:A|iOS)?\/([\d.]+)/],
		["Opera", /(?:OPR|OPiOS|Opera)\/([\d.]+)/],
		["Samsung Internet", /SamsungBrowser\/([\d.]+)/],
		["Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/],
		["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/],
		["Safari", /Version\/([\d.]+).*Safari/],
	];

	for (const [name, pattern] of checks) {
		const match = source.match(pattern);
		if (match) return { browser: name, browserVersion: match[1] };
	}

	if (clientHints) {
		const brands = [...clientHints.matchAll(/"([^"]+)";v="([^"]+)"/g)].map(
			(match) => [match[1], match[2]],
		);
		const preferred =
			brands.find(
				([name]) => !/Not.?A.?Brand/i.test(name) && !/Chromium/i.test(name),
			) || brands.find(([name]) => /Chromium/i.test(name));
		if (preferred) {
			return { browser: preferred[0], browserVersion: preferred[1] };
		}
	}

	return { browser: null, browserVersion: null };
}

function parseOs(ua, clientPlatform) {
	const platform = clean(clientPlatform, 32)?.replace(/"/g, "");
	if (platform) return platform;

	const source = ua || "";
	if (/Windows NT 10\.0/.test(source)) return "Windows";
	if (/Windows NT 6\.3/.test(source)) return "Windows 8.1";
	if (/Windows NT 6\.2/.test(source)) return "Windows 8";
	if (/Windows NT 6\.1/.test(source)) return "Windows 7";
	if (/Android/.test(source)) return "Android";
	if (/iPhone|iPad|iPod/.test(source)) return "iOS";
	if (/Mac OS X/.test(source)) return "macOS";
	if (/CrOS/.test(source)) return "ChromeOS";
	if (/Linux/.test(source)) return "Linux";
	return null;
}

function parseDevice(ua, isBot) {
	if (isBot) return "bot";
	const source = ua || "";
	if (!source) return null;
	if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(source)) {
		return "tablet";
	}
	if (/Mobi|Android|iPhone|iPod|Windows Phone/i.test(source)) return "mobile";
	return "desktop";
}

function parseUserAgent(ua, clientHints, clientPlatform) {
	const isBot = !!ua && BOT_RE.test(ua);
	const { browser, browserVersion } = parseBrowser(ua, clientHints);
	const os = parseOs(ua, clientPlatform);
	const deviceType = parseDevice(ua, isBot);
	return { browser, browserVersion, os, deviceType, isBot };
}

function shouldLog(req) {
	if (req.method === "OPTIONS" || req.method === "HEAD") return false;
	if (req.path === "/health") return false;
	// Verification must stay privacy-first: never log raw IP/UA for these paths.
	if (req.path === "/verify" || req.path === "/api/verify") return false;
	if (STATIC_EXT_RE.test(req.path || "")) return false;
	return true;
}

function webVisitLogger(req, res, next) {
	if (!shouldLog(req)) return next();

	const startedAt = process.hrtime.bigint();

	res.on("finish", () => {
		const prisma = req.app?.locals?.client?.db?.prisma;
		if (!prisma?.webVisit) return;

		const durationMs = Math.round(
			Number(process.hrtime.bigint() - startedAt) / 1e6,
		);
		const userAgent = clean(req.get("user-agent"), 512);
		const clientHints = clean(req.get("sec-ch-ua"), 512);
		const clientPlatform = clean(req.get("sec-ch-ua-platform"), 32);
		const ua = parseUserAgent(userAgent, clientHints, clientPlatform);
		const route = Array.isArray(req.route?.path)
			? req.route.path.join(",")
			: req.route?.path;
		const guildId = clean(req.params?.guildId || req.query?.guildId, 32);
		const language = clean(req.get("accept-language")?.split(",")[0], 35);

		prisma.webVisit
			.create({
				data: {
					ip: getClientIp(req),
					method: req.method,
					path: clean(req.path, 512) || "/",
					route: clean(route, 512),
					guildId: /^\d{17,20}$/.test(guildId || "") ? guildId : null,
					statusCode: res.statusCode || null,
					durationMs,
					userId: clean(req.session?.user?.id, 32),
					userAgent,
					browser: ua.browser,
					browserVersion: ua.browserVersion,
					os: ua.os,
					deviceType: ua.deviceType,
					language,
					referer: clean(req.get("referer"), 512),
					country: getCountry(req),
					isBot: ua.isBot,
				},
			})
			.catch((err) => log.warn("Failed to record visit:", err.message));
	});

	next();
}

module.exports = {
	webVisitLogger,
	parseUserAgent,
	getClientIp,
};
