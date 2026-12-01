// Small durable job queue for alt detection. Jobs are deduped by key so event
// replays and repeated evidence do not fan out into duplicate work.
const { getLogger } = require("../logger");

const log = getLogger("AltJobs");

const STALE_MS = 10 * 60 * 1000;

async function enqueue(
	prisma,
	{ type, dedupeKey, guildId = null, payload = {}, runAt = new Date(), maxAttempts = 5 },
) {
	if (!type || !dedupeKey) return null;
	try {
		return await prisma.altJob.create({
			data: { type, dedupeKey, guildId, payload, runAt, maxAttempts },
		});
	} catch (err) {
		if (err?.code === "P2002") return null;
		throw err;
	}
}

async function claimNext(prisma, types = []) {
	const now = new Date();
	const where = {
		status: "pending",
		runAt: { lte: now },
		...(types.length ? { type: { in: types } } : {}),
	};
	const job = await prisma.altJob.findFirst({
		where,
		orderBy: { runAt: "asc" },
	});
	if (!job) return null;
	const claimed = await prisma.altJob.updateMany({
		where: { id: job.id, status: "pending" },
		data: { status: "running", lockedAt: now, attempts: { increment: 1 } },
	});
	if (!claimed?.count) return null;
	return { ...job, status: "running", lockedAt: now, attempts: job.attempts + 1 };
}

async function complete(prisma, id) {
	return prisma.altJob
		.update({
			where: { id },
			data: { status: "done", lockedAt: null, lastError: null },
		})
		.catch(() => null);
}

async function fail(prisma, job, err) {
	const message = String(err?.message || err || "unknown error").slice(0, 500);
	const attempts = Number(job?.attempts || 1);
	const maxAttempts = Number(job?.maxAttempts || 5);
	if (attempts >= maxAttempts) {
		log.warn?.(`job ${job?.id} failed permanently: ${message}`);
		return prisma.altJob
			.update({
				where: { id: job.id },
				data: { status: "failed", lockedAt: null, lastError: message },
			})
			.catch(() => null);
	}
	const delay = Math.min(60 * 60 * 1000, 30 * 1000 * 2 ** Math.max(0, attempts - 1));
	return prisma.altJob
		.update({
			where: { id: job.id },
			data: {
				status: "pending",
				lockedAt: null,
				lastError: message,
				runAt: new Date(Date.now() + delay),
			},
		})
		.catch(() => null);
}

async function reapStale(prisma, olderThanMs = STALE_MS) {
	const cutoff = new Date(Date.now() - olderThanMs);
	return prisma.altJob
		.updateMany({
			where: { status: "running", lockedAt: { lt: cutoff } },
			data: { status: "pending", lockedAt: null },
		})
		.catch(() => ({ count: 0 }));
}

module.exports = {
	STALE_MS,
	enqueue,
	claimNext,
	complete,
	fail,
	reapStale,
};
