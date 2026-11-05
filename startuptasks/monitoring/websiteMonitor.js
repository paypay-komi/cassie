const https = require("https");
const net = require("net");
const { getLogger } = require("../../lib/logger");

const DEFAULT_INTERVAL_MS = 60 * 1000;
const DEFAULT_FAILURE_THRESHOLD = 2;
const DEFAULT_REMINDER_MS = 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 10 * 1000;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_DOH_BYTES = 64 * 1024;

function envInt(name, fallback, min, max) {
	const value = Number.parseInt(process.env[name] || "", 10);
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

function isPublicIPv4(ip) {
	if (!net.isIPv4(ip)) return false;
	const parts = ip.split(".").map(Number);
	const [a, b, c] = parts;
	if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
	if (a === 100 && b >= 64 && b <= 127) return false;
	if (a === 169 && b === 254) return false;
	if (a === 172 && b >= 16 && b <= 31) return false;
	if (a === 192 && b === 168) return false;
	if (a === 192 && b === 0 && c === 0) return false;
	if (a === 192 && b === 0 && c === 2) return false;
	if (a === 198 && (b === 18 || b === 19)) return false;
	if (a === 198 && b === 51 && c === 100) return false;
	if (a === 203 && b === 0 && c === 113) return false;
	return true;
}

function formatError(err) {
	return String(err?.message || err)
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 500);
}

function formatDuration(ms) {
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const remaining = minutes % 60;
	return remaining ? `${hours}h ${remaining}m` : `${hours}h`;
}

function requestJson(url, headers, timeoutMs) {
	return new Promise((resolve, reject) => {
		const req = https.get(
			url,
			{ headers, timeout: timeoutMs },
			(res) => {
				let body = "";
				res.setEncoding("utf8");
				res.on("data", (chunk) => {
					body += chunk;
					if (body.length > MAX_DOH_BYTES) {
						req.destroy(new Error("DNS response too large"));
					}
				});
				res.on("end", () => {
					if (res.statusCode !== 200) {
						reject(new Error(`HTTP ${res.statusCode}`));
						return;
					}
					try {
						resolve(JSON.parse(body));
					} catch {
						reject(new Error("invalid DNS JSON"));
					}
				});
			},
		);
		req.on("timeout", () => {
			req.destroy(new Error(`DNS request timed out after ${timeoutMs}ms`));
		});
		req.on("error", reject);
	});
}

async function resolveWithDoh(hostname, provider) {
	const url = new URL(provider.url);
	url.searchParams.set("name", hostname);
	url.searchParams.set("type", "A");
	const body = await requestJson(url, provider.headers, 8000);
	if (body.Status !== 0) {
		throw new Error(`DNS status ${body.Status}`);
	}
	const answers = Array.isArray(body.Answer)
		? body.Answer.filter((answer) => answer.type === 1).map(
				(answer) => answer.data,
			)
		: [];
	if (!answers.length) {
		throw new Error("no A records");
	}
	const publicIps = answers.filter(isPublicIPv4);
	if (!publicIps.length) {
		throw new Error(`non-public A record(s): ${answers.join(", ")}`);
	}
	return [...new Set(publicIps)];
}

async function resolvePublicIps(hostname) {
	if (net.isIPv4(hostname)) {
		if (!isPublicIPv4(hostname)) {
			throw new Error(`monitor host is not public: ${hostname}`);
		}
		return { ips: [hostname], source: "literal" };
	}

	const providers = [
		{
			name: "Google DNS",
			url: "https://dns.google/resolve",
			headers: { Accept: "application/dns-json" },
		},
		{
			name: "Cloudflare DNS",
			url: "https://cloudflare-dns.com/dns-query",
			headers: { Accept: "application/dns-json" },
		},
	];
	const errors = [];
	for (const provider of providers) {
		try {
			const ips = await resolveWithDoh(hostname, provider);
			return { ips, source: provider.name };
		} catch (err) {
			errors.push(`${provider.name}: ${formatError(err)}`);
		}
	}
	throw new Error(`public DNS lookup failed (${errors.join("; ")})`);
}

function requestPublic({
	hostname,
	ip,
	path,
	port = 443,
	timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
	return new Promise((resolve, reject) => {
		const startedAt = Date.now();
		const hostHeader = port === 443 ? hostname : `${hostname}:${port}`;
		const req = https.request(
			{
				hostname,
				port,
				path,
				method: "GET",
				servername: hostname,
				lookup: (name, options, callback) => {
					if (options?.all) {
						callback(null, [{ address: ip, family: 4 }]);
						return;
					}
					callback(null, ip, 4);
				},
				headers: {
					Host: hostHeader,
					"User-Agent": "CassieSiteMonitor/1.0",
					Accept: "text/html,application/json",
					"Cache-Control": "no-cache",
				},
				timeout: timeoutMs,
			},
			(res) => {
				let body = "";
				res.setEncoding("utf8");
				res.on("data", (chunk) => {
					body += chunk;
					if (body.length > MAX_BODY_BYTES) {
						req.destroy(new Error("response too large"));
					}
				});
				res.on("end", () => {
					resolve({
						ip,
						statusCode: res.statusCode,
						latencyMs: Date.now() - startedAt,
						body,
					});
				});
			},
		);
		req.on("timeout", () => {
			req.destroy(new Error(`request timed out after ${timeoutMs}ms`));
		});
		req.on("error", reject);
		req.end();
	});
}

async function checkSite(config, fetchPublic = requestPublic) {
	const { ips, source } = await resolvePublicIps(config.hostname);
	const errors = [];
	for (const ip of ips.slice(0, 4)) {
		try {
			const result = await fetchPublic({
				hostname: config.hostname,
				ip,
				path: config.path,
				port: config.port,
				timeoutMs: config.timeoutMs,
			});
			if (result.statusCode !== 200) {
				throw new Error(`HTTP ${result.statusCode}`);
			}
			let payload;
			try {
				payload = JSON.parse(result.body);
			} catch {
				throw new Error("invalid JSON from /health");
			}
			if (!payload?.ok || payload.service !== "cassie-web") {
				throw new Error("health payload invalid");
			}
			return { ...result, payload, resolvedVia: source };
		} catch (err) {
			errors.push(`${ip}: ${formatError(err)}`);
		}
	}
	throw new Error(`all public ingress IPs failed (${errors.join("; ")})`);
}

function getMonitorConfig() {
	const raw = process.env.SITE_MONITOR_URL || process.env.BASE_URL;
	if (!raw) {
		throw new Error("SITE_MONITOR_URL or BASE_URL is not set");
	}

	let base;
	try {
		base = new URL(raw);
	} catch {
		throw new Error("monitor URL is invalid");
	}
	if (base.protocol !== "https:") {
		throw new Error("monitor URL must use https");
	}
	if (
		!base.hostname ||
		base.hostname === "localhost" ||
		base.hostname === "127.0.0.1" ||
		base.hostname === "::1"
	) {
		throw new Error("monitor URL must be public");
	}

	const health = new URL("/health", base.origin);
	return {
		url: health.href,
		hostname: health.hostname,
		path: `${health.pathname}${health.search}`,
		port: Number(health.port || 443),
		intervalMs: envInt(
			"SITE_MONITOR_INTERVAL_MS",
			DEFAULT_INTERVAL_MS,
			15000,
			24 * 60 * 60 * 1000,
		),
		failureThreshold: envInt(
			"SITE_MONITOR_FAILURE_THRESHOLD",
			DEFAULT_FAILURE_THRESHOLD,
			1,
			10,
		),
		reminderMs: envInt(
			"SITE_MONITOR_REMINDER_MS",
			DEFAULT_REMINDER_MS,
			5 * 60 * 1000,
			24 * 60 * 60 * 1000,
		),
		timeoutMs: envInt(
			"SITE_MONITOR_TIMEOUT_MS",
			DEFAULT_TIMEOUT_MS,
			2000,
			30000,
		),
	};
}

const task = {
	name: "websiteMonitor",
	description: "Monitor public site health and DM the owner on failure/recovery",
	needsReadyClient: true,
	shard0Only: true,
	reloadAble: true,
	running: false,
	checking: false,
	initialTimer: null,
	intervalTimer: null,
	config: null,
	client: null,
	consecutiveFailures: 0,
	down: false,
	downSince: null,
	lastAlertAt: 0,
	runId: 0,
	firstCheck: true,

	async execute(client) {
		if (this.running) return;
		const log = getLogger("WebsiteMonitor");
		let config;
		try {
			config = getMonitorConfig();
		} catch (err) {
			log.warn(`Website monitor disabled: ${formatError(err)}`);
			return;
		}

		this.client = client;
		this.config = config;
		this.running = true;
		this.runId++;
		this.consecutiveFailures = 0;
		this.down = false;
		this.downSince = null;
		this.lastAlertAt = 0;
		this.firstCheck = true;

		log.info(
			`Monitoring ${config.url} every ${Math.round(
				config.intervalMs / 1000,
			)}s via public DNS`,
		);
		this.initialTimer = setTimeout(() => {
			this.runCheck(client).catch((err) => {
				log.error("Initial site check failed:", err);
			});
		}, 10000);
		this.initialTimer.unref?.();
	},

	scheduleNext(client, delay) {
		if (!this.running) return;
		if (this.intervalTimer) clearTimeout(this.intervalTimer);
		this.intervalTimer = setTimeout(() => {
			this.runCheck(client).catch((err) => {
				getLogger("WebsiteMonitor").error("Site check failed:", err);
			});
		}, delay);
		this.intervalTimer.unref?.();
	},

	async runCheck(client) {
		if (!this.running || this.checking) return;
		const config = this.config;
		if (!config) return;
		const runId = this.runId;
		const log = getLogger("WebsiteMonitor");
		this.checking = true;

		try {
			const result = await checkSite(config);
			this.consecutiveFailures = 0;

			if (this.down) {
				const downtimeMs = this.downSince
					? Date.now() - this.downSince
					: null;
				this.down = false;
				this.downSince = null;
				this.lastAlertAt = 0;
				log.info(
					`Site recovered: HTTP ${result.statusCode} in ${result.latencyMs}ms via ${result.ip}`,
				);
				await this.sendOwnerDM(
					client,
					[
						"[Cassie monitor] Site is back UP",
						`URL: ${config.url}`,
						`Response: HTTP ${result.statusCode} in ${result.latencyMs}ms`,
						`Ingress: ${result.ip} (${result.resolvedVia})`,
						downtimeMs !== null
							? `Downtime: ~${formatDuration(downtimeMs)}`
							: null,
					]
						.filter(Boolean)
						.join("\n"),
				);
			} else if (this.firstCheck) {
				this.firstCheck = false;
				log.info(
					`Site healthy: HTTP ${result.statusCode} in ${result.latencyMs}ms via ${result.ip}`,
				);
			} else {
				log.debug(
					`Site healthy: HTTP ${result.statusCode} in ${result.latencyMs}ms via ${result.ip}`,
				);
			}
		} catch (err) {
			const reason = formatError(err);
			this.consecutiveFailures++;
			log.warn(
				`Site check failed (${this.consecutiveFailures}/${config.failureThreshold}): ${reason}`,
			);

			if (this.consecutiveFailures >= config.failureThreshold) {
				const now = Date.now();
				const shouldAlert =
					!this.down || now - this.lastAlertAt >= config.reminderMs;
				if (!this.down) {
					this.down = true;
					this.downSince = now;
				}
				if (shouldAlert) {
					this.lastAlertAt = now;
					await this.sendOwnerDM(
						client,
						[
							"[Cassie monitor] Site is DOWN",
							`URL: ${config.url}`,
							`Reason: ${reason}`,
							`Consecutive failures: ${this.consecutiveFailures}`,
							this.downSince
								? `Down since: ${new Date(
										this.downSince,
									).toISOString()}`
								: null,
						]
							.filter(Boolean)
							.join("\n"),
					);
				}
			}
		} finally {
			this.checking = false;
			if (this.running && this.runId === runId) {
				this.scheduleNext(client, config.intervalMs);
			}
		}
	},

	async sendOwnerDM(client, content) {
		const log = getLogger("WebsiteMonitor");
		const ownerId = process.env.OWNER_ID || client.owners?.[0];
		if (!ownerId) {
			log.warn("No OWNER_ID or client.owners[0] configured for alerts");
			return;
		}
		try {
			const user = await client.users.fetch(ownerId);
			await user.send({
				content,
				allowedMentions: { parse: [] },
			});
			log.info(`Sent site alert DM to ${ownerId}`);
		} catch (err) {
			log.error(`Failed to DM site alert to ${ownerId}:`, err);
		}
	},

	cleanup() {
		this.running = false;
		this.checking = false;
		if (this.initialTimer) clearTimeout(this.initialTimer);
		if (this.intervalTimer) clearTimeout(this.intervalTimer);
		this.initialTimer = null;
		this.intervalTimer = null;
		this.config = null;
		this.client = null;
	},

	cleanUp() {
		this.cleanup();
	},

	recheck(client) {
		this.cleanup();
		return this.execute(client);
	},
};

module.exports = Object.assign(task, {
	checkSite,
	resolvePublicIps,
	isPublicIPv4,
	requestPublic,
	getMonitorConfig,
});
