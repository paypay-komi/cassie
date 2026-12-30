const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const axios = require("axios");
const { getLogger } = require("../../lib/logger");
const { webVisitLogger } = require("../../lib/webVisitLogger");
const { getSiteStats } = require("../../lib/siteStats");
const { safeNextPath } = require("../../lib/safeRedirect");

async function closeStaleListener(port, ignoredServer, log) {
	let closed = 0;
	for (const handle of process._getActiveHandles()) {
		if (handle === ignoredServer || !handle?.listening) continue;
		let address;
		try {
			address = handle.address?.();
		} catch {
			continue;
		}
		if (!address || Number(address.port) !== Number(port)) continue;

		await new Promise((resolve) => {
			let settled = false;
			const done = () => {
				if (settled) return;
				settled = true;
				resolve();
			};
			try {
				handle.close(done);
			} catch {
				done();
			}
			handle.closeAllConnections?.();
			const timer = setTimeout(done, 3000);
			timer.unref?.();
		});
		closed++;
		log.warn(`Closed stale listener on port ${port}`);
	}
	return closed;
}

function walk(dir) {
	const files = fs.readdirSync(dir);
	let out = [];

	for (const file of files) {
		const full = path.join(dir, file);

		if (fs.statSync(full).isDirectory()) {
			out = out.concat(walk(full));
		} else {
			out.push(full);
		}
	}

	return out;
}

module.exports = {
	name: "webserver",
	shard0Only: true,
	reloadAble: true,

	app: null,
	server: null,
	visitCleanupTimer: null,

	async execute(client) {
		const log = getLogger("WebServer");

		if (client.__cassieWebServer && client.__cassieWebServer !== this) {
			try {
				await client.__cassieWebServer.cleanup();
			} catch (err) {
				log.warn("Failed to clean up previous web server:", err.message);
			}
		}

		this.botClient = client;
		client.__cassieWebServer = this;

		const app = express();
		this.app = app;

		// REQUIRED for funnel / HTTPS cookies
		app.set("trust proxy", 1);

		// Capture raw body bytes on every request before any parsing.
		// Webhook HMAC verification needs the exact raw string, not the
		// re-serialized object. Each parser's verify callback fires when it
		// actually reads the body; subsequent parsers skip because req._body
		// is already set.
		app.use(
			express.json({
				verify: (req, res, buf, enc) => {
					req.rawBody = buf.toString(enc || "utf8");
				},
			}),
		);
		app.use(
			express.urlencoded({
				extended: true,
				verify: (req, res, buf, enc) => {
					if (!req.rawBody) req.rawBody = buf.toString(enc || "utf8");
				},
			}),
		);
		// Catch-all for non-JSON, non-form text bodies (JWT webhooks, etc.)
		app.use(
			express.text({
				type: "*/*",
				verify: (req, res, buf, enc) => {
					if (!req.rawBody) req.rawBody = buf.toString(enc || "utf8");
				},
			}),
		);

		// The music video Activity has its own limits and needs no website session.
		require("../../lib/music/activityWeb").mountActivity(app, client);

		// CORS (safe for OAuth + dashboard)
		app.use(
			cors({
				origin: process.env.BASE_URL,
				credentials: true,
			}),
		);

		// -----------------------------
		// RATE LIMITING
		// -----------------------------
		const generalLimiter = rateLimit({
			windowMs: 60 * 1000,
			max: 1000,
			standardHeaders: true,
			legacyHeaders: false,
			message: { ok: false, error: "Too many requests, slow down" },
		});
		app.use(generalLimiter);

		const apiLimiter = rateLimit({
			windowMs: 60 * 1000,
			max: 500,
			standardHeaders: true,
			legacyHeaders: false,
			message: { ok: false, error: "Too many requests, slow down" },
		});

		app.use("/api/", apiLimiter);
		app.use(
			"/webhook/",
			rateLimit({
				windowMs: 60 * 1000,
				max: 200,
				standardHeaders: true,
				legacyHeaders: false,
				message: { ok: false, error: "Too many requests" },
			}),
		);

		app.get("/health", (req, res) => {
			res.set("Cache-Control", "no-store");
			res.json({
				ok: true,
				service: "cassie-web",
				uptime: Math.round(process.uptime()),
				timestamp: new Date().toISOString(),
			});
		});

		// -----------------------------
		// SESSION MIDDLEWARE (Prisma)
		// -----------------------------
		const sessionMiddleware = require("../../dashboard/session");
		app.use(sessionMiddleware);
		app.use(webVisitLogger);
		app.use(require("../../lib/utility/audit").auditMiddleware);

		console.log(`${process.env.BASE_URL}/auth/discord/callback`);
		// CALLBACK → exchange code → session

		// logout (optional but useful)
		app.get("/logout", (req, res) => {
			const next = safeNextPath(req.query?.next, "/");
			req.session.destroy(() => {
				res.redirect(next);
			});
		});

		// -----------------------------
		// STATIC FILES
		// -----------------------------
		app.use(express.static(path.join(process.cwd(), "public")));

		// Hidden reeps easter egg (static files, no tracking)
		app.get("/reeps-egg.js", (req, res) => {
			res.type("application/javascript").sendFile(
				path.join(process.cwd(), "views", "reeps-egg.js"),
			);
		});
		app.get("/reeps-egg.webp", (req, res) => {
			res.type("image/webp").sendFile(
				path.join(process.cwd(), "views", "reeps-egg.webp"),
			);
		});

		// Serve guild dashboard assets from views/
		app.use("/guild.css", (req, res) => {
			res.sendFile(path.join(process.cwd(), "views", "guild.css"));
		});
		app.use("/dashboard", (req, res, next) => {
			const baseDir = path.join(process.cwd(), "views", "dashboard");
			const filePath = path.resolve(baseDir, req.path.replace(/^[/\\]+/, ""));
			const ext = path.extname(filePath);
			const inBase = filePath === baseDir || filePath.startsWith(baseDir + path.sep);
			if (inBase && (ext === ".html" || ext === ".js" || ext === ".css")) {
				// ES module tab loaders need an explicit JS MIME type.
				if (ext === ".js") res.type("application/javascript");
				else if (ext === ".css") res.type("text/css");
				return res.sendFile(filePath, (err) => {
					if (err) res.status(404).end();
				});
			}
			next();
		});

		// -----------------------------
		// BASIC ROUTES
		// -----------------------------
		app.get("/", async (req, res) => {
			const stats = await getSiteStats(client);
			const html = fs
				.readFileSync(
					path.join(process.cwd(), "views", "landing.html"),
					"utf8",
				)
				.replace("{{guildCount}}", String(stats.guilds ?? "?"))
				.replace("{{memberCount}}", String(stats.members ?? "?"))
				.replace("{{cmdCount}}", String(stats.commands ?? 0))
				.replace("{{userCount}}", String(stats.users ?? 0))
				.replace("{{messageCount}}", String(stats.messages ?? 0))
				.replace("{{visitCount}}", String(stats.visits ?? 0))
				.replace("{{eventCount}}", String(stats.events ?? 0))
				.replace("{{channelCount}}", String(stats.channels ?? 0))
				.replace("{{automodRoleCount}}", String(stats.automodRoles ?? 0))
				.replace(
					"{{automodFilterCount}}",
					String(stats.automodFilters ?? 0),
				)
				.replace(
					"{{moderationCaseCount}}",
					String(stats.moderationCases ?? 0),
				)
				.replace("{{ticketCount}}", String(stats.tickets ?? 0))
				.replace("{{daysOnline}}", String(stats.daysOnline ?? 0))
				.replace("{{commandsToday}}", String(stats.commandsToday ?? 0))
				.replace("{{messagesToday}}", String(stats.messagesToday ?? 0))
				.replace("{{uniqueMembers}}", String(stats.uniqueMembers ?? 0))
				.replace(
					"{{mostUsedCommand}}",
					String(stats.mostUsedCommand ?? "—"),
				)
				.replace(
					"{{mostPopularFeature}}",
					String(stats.mostPopularFeature ?? "—"),
				)
				.replace("{{gamesPlayed}}", String(stats.gamesPlayed ?? 0))
				.replace("{{ideasSubmitted}}", String(stats.ideasSubmitted ?? 0))
				.replace(
					"{{automodDetections}}",
					String(stats.automodDetections ?? 0),
				)
				.replace(
					"{{remindersDelivered}}",
					String(stats.remindersDelivered ?? 0),
				)
				.replace("{{peakServers}}", String(stats.peakServers ?? 0))
				.replace("{{peakMembers}}", String(stats.peakMembers ?? 0))
				.replace(
					"{{commandsPerDay}}",
					String(stats.commandsPerDay ?? 0),
				)
				.replace(
					"{{returningUsers}}",
					String(stats.returningUsers ?? 0),
				)
				.replace(
					"{{lastRestart}}",
					String(stats.lastRestart ?? "unknown"),
				);
			res.send(html);
		});

		// -----------------------------
		// YOUR ROUTE LOADER (UNCHANGED)
		// -----------------------------
		const routesDir = path.join(process.cwd(), "routes");
		const files = walk(routesDir).filter((f) => f.endsWith(".js"));

		const baseUrl =
			process.env.BASE_URL ||
			`http://localhost:${process.env.PORT || 3000}`;

		for (const file of files) {
			// One broken route must not keep the whole site offline (502).
			try {
				delete require.cache[require.resolve(file)];
				const route = require(file);
				if (!route?.path || !route?.handler) continue;

				const method = (route.method || "post").toLowerCase();
				const middleware = route.middleware || [];

				app[method](route.path, ...middleware, route.handler);

				const fullUrl = new URL(route.path, baseUrl).href;

				log.info(`[route] ${method.toUpperCase()} ${fullUrl}`);
			} catch (err) {
				log.error(`Skipping broken route ${file}: ${err.message}`);
			}
		}

		// -----------------------------
		// 404 HANDLER
		// -----------------------------
		app.use((req, res) => {
			const isApi =
				req.path.startsWith("/api/") ||
				req.path.startsWith("/webhook/");
			if (isApi) {
				res.status(404).json({ ok: false, error: "not found" });
			} else {
				res.status(404).sendFile(
					path.join(process.cwd(), "views", "404.html"),
				);
			}
		});

		// -----------------------------
		// START SERVER
		// -----------------------------
		const listen = async () => {
			this.server = app.listen(3000);
			await new Promise((resolve, reject) => {
				const onListening = () => {
					this.server.off("error", onError);
					log.info("webserver running on 3000");
					resolve();
				};
				const onError = (err) => {
					this.server.off("listening", onListening);
					reject(err);
				};
				this.server.once("listening", onListening);
				this.server.once("error", onError);
			});
			this.server.on("error", (err) => {
				log.error("Web server error:", err);
			});
		};

		try {
			await listen();
		} catch (err) {
			if (err?.code !== "EADDRINUSE") throw err;
			log.warn("Port 3000 is still in use; closing the stale listener and retrying.");
			const closed = await closeStaleListener(3000, this.server, log);
			if (!closed) {
				log.warn("No stale listener handle was found; retrying once.");
			}
			await listen();
		}

		// Expose client to route handlers via app.locals
		app.locals.client = client;
		client.app = app;

		const retentionDays = Math.max(
			1,
			Number.parseInt(process.env.WEB_VISIT_RETENTION_DAYS || "30", 10) || 30,
		);
		const pruneVisits = async () => {
			const prisma = client.db?.prisma;
			if (!prisma?.webVisit) return;
			try {
				const cutoff = new Date(
					Date.now() - retentionDays * 24 * 60 * 60 * 1000,
				);
				const result = await prisma.webVisit.deleteMany({
					where: { createdAt: { lt: cutoff } },
				});
				if (result.count > 0) {
					log.info(
						`Pruned ${result.count} web visits older than ${retentionDays} days`,
					);
				}
			} catch (err) {
				log.warn("Failed to prune web visits:", err.message);
			}
		};
		pruneVisits();
		this.visitCleanupTimer = setInterval(
			pruneVisits,
			6 * 60 * 60 * 1000,
		);
		this.visitCleanupTimer.unref?.();
	},

	async cleanup() {
		if (this.visitCleanupTimer) {
			clearInterval(this.visitCleanupTimer);
			this.visitCleanupTimer = null;
		}
		if (this.server) {
			await new Promise((resolve) => this.server.close(resolve));
		}
		this.server = null;
		this.app = null;
		if (this.botClient?.__cassieWebServer === this) {
			this.botClient.__cassieWebServer = null;
		}
		this.botClient = null;
	},
};
