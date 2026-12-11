// Lightweight gateway-event counter. Counts every loaded Discord event in
// memory and flushes the total to GlobalStats in batches so high-volume events
// do not cause one database write each.
const { getLogger } = require("./logger");

const log = getLogger("EventMetrics");
const FLUSH_MS = 15 * 1000;
const pending = new Map();
let clientRef = null;
let timer = null;
let flushing = false;

function scheduleFlush() {
	if (timer) return;
	timer = setInterval(() => {
		flush().catch(() => {});
	}, FLUSH_MS);
	timer.unref?.();
}

function record(client, eventName) {
	if (!eventName) return;
	pending.set(eventName, (pending.get(eventName) || 0) + 1);
	if (client) clientRef = client;
	scheduleFlush();
}

async function flush() {
	if (flushing) return { flushed: 0 };
	const prisma = clientRef?.db?.prisma;
	if (!prisma?.globalStats) return { flushed: 0 };

	let total = 0;
	for (const count of pending.values()) {
		total += count;
	}
	if (!total) return { flushed: 0 };

	const batch = new Map(pending);
	pending.clear();
	flushing = true;
	try {
		await prisma.globalStats.upsert({
			where: { id: "global" },
			update: { events: { increment: total } },
			create: { id: "global", events: total },
		});
		return { flushed: total };
	} catch (err) {
		for (const [name, count] of batch) {
			pending.set(name, (pending.get(name) || 0) + count);
		}
		log.warn(`Event metric flush failed: ${err.message}`);
		return { flushed: 0 };
	} finally {
		flushing = false;
	}
}

function stop() {
	if (timer) clearInterval(timer);
	timer = null;
}

module.exports = { record, flush, stop };
