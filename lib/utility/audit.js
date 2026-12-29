"use strict";

const SECRET = /pass|token|secret|authorization|cookie|key/i;

function summarizeBody(body, max = 400) {
	if (!body || typeof body !== "object" || Array.isArray(body)) return "";
	const parts = [];
	for (const [key, value] of Object.entries(body)) {
		if (value == null) continue;
		if (SECRET.test(key)) {
			parts.push(`${key}=[hidden]`);
			continue;
		}
		// Mask secrets nested inside objects such as panel values.
		const shown = typeof value === "object"
			? JSON.stringify(value, (k, v) => (k && SECRET.test(k) ? "[hidden]" : v))
			: String(value);
		parts.push(`${key}=${shown.slice(0, 80)}`);
	}
	return parts.join(", ").slice(0, max);
}

function auditRequest(req) {
	const method = req.method || "";
	if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return null;
	const userId = req.session?.user?.id;
	if (!userId) return null;
	const path = req.path || "";
	if (path.startsWith("/api/votes") || path.startsWith("/webhook")) return null;
	if (!path.startsWith("/api/") && !path.startsWith("/dashboard")) return null;
	// Personal settings and command-runner input can be private to the user.
	if (path === "/api/data/guild-command-run") return null;
	if (path === "/api/data/guild-panels-update" && req.body?.page === "personal") return null;
	const guildId = req.body?.guildId || req.query?.guildId || null;
	return {
		guildId: guildId ? String(guildId) : null,
		userId: String(userId),
		action: `${method} ${path}`.slice(0, 200),
		detail: summarizeBody(req.body),
	};
}

async function recordAudit(prisma, entry) {
	if (!prisma?.utilityAuditEntry?.create || !entry?.userId || !entry?.action) return;
	await prisma.utilityAuditEntry.create({
		data: {
			guildId: entry.guildId || null,
			userId: String(entry.userId),
			action: String(entry.action).slice(0, 200),
			detail: String(entry.detail || "").slice(0, 500),
		},
	});
}

function auditMiddleware(req, res, next) {
	res.on("finish", () => {
		if (res.statusCode >= 400) return;
		const entry = auditRequest(req);
		if (!entry) return;
		const prisma = req.app?.locals?.client?.db?.prisma;
		recordAudit(prisma, entry).catch(() => {});
	});
	next();
}

module.exports = { summarizeBody, auditRequest, recordAudit, auditMiddleware };
