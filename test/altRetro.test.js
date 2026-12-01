const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(require.resolve("./automod.test.js")), "..");
const RETRO = path.join(ROOT, "lib", "alt", "retro.js");
const DETECTOR = path.join(ROOT, "lib", "alt", "detector.js");
const JOBS = path.join(ROOT, "lib", "alt", "jobs.js");
const CONFIG = path.join(ROOT, "lib", "alt", "config.js");

function withMocks({ cfg, bans, detect }, fn) {
	const old = {
		detector: require.cache[DETECTOR],
		jobs: require.cache[JOBS],
		config: require.cache[CONFIG],
		retro: require.cache[RETRO],
	};
	const enqueued = [];
	const audits = [];
	require.cache[DETECTOR] = {
		id: DETECTOR,
		filename: DETECTOR,
		loaded: true,
		exports: { detectForBan: detect },
	};
	require.cache[JOBS] = {
		id: JOBS,
		filename: JOBS,
		loaded: true,
		exports: {
			enqueue: async (prisma, payload) => {
				enqueued.push(payload);
				return { id: `job-${enqueued.length}` };
			},
		},
	};
	require.cache[CONFIG] = {
		id: CONFIG,
		filename: CONFIG,
		loaded: true,
		exports: { getConfig: async () => cfg },
	};
	delete require.cache[RETRO];
	const retro = require(RETRO);
	const prisma = {
		altBan: { findMany: async () => bans },
		altAuditLog: {
			create: async (args) => {
				audits.push(args.data);
				return args.data;
			},
		},
	};
	return Promise.resolve(fn({ retro, prisma, enqueued, audits })).finally(() => {
		for (const [key, value] of Object.entries(old)) {
			const file = { detector: DETECTOR, jobs: JOBS, config: CONFIG, retro: RETRO }[key];
			if (value) require.cache[file] = value;
			else delete require.cache[file];
		}
	});
}

const CFG = {
	enabled: true,
	retrospectiveEnabled: true,
	retroDepth: 2,
	retroBatchSize: 2,
};

test("retro scans paginate with a cursor and enqueue the next page", async () => {
	await withMocks(
		{
			cfg: CFG,
			bans: [
				{ id: "ban-1", userId: "u1" },
				{ id: "ban-2", userId: "u2" },
			],
			detect: async () => ({ incomplete: false }),
		},
		async ({ retro, prisma, enqueued }) => {
			const result = await retro.runRetroScan({
				client: {},
				prisma,
				job: { id: "job-current", guildId: "g1", payload: { guildId: "g1" } },
			});
			assert.equal(result.scans, 2);
			assert.equal(result.nextQueued, true);
			const next = enqueued.find((job) => job.payload?.cursorId);
			assert.ok(next);
			assert.equal(next.payload.cursorId, "ban-2");
		},
	);
});

test("retro scan failures are audited and retried without failing the whole page", async () => {
	await withMocks(
		{
			cfg: CFG,
			bans: [{ id: "ban-1", userId: "u1" }],
			detect: async ({ bannedUserId }) => {
				if (bannedUserId === "u1") throw new Error("db exploded");
				return { incomplete: false };
			},
		},
		async ({ retro, prisma, enqueued, audits }) => {
			const result = await retro.runRetroScan({
				client: {},
				prisma,
				job: { id: "job-current", guildId: "g1", payload: { guildId: "g1" } },
			});
			assert.equal(result.failed, 1);
			assert.ok(audits.some((row) => row.action === "scan_failed"));
			const retry = enqueued.find(
				(job) => job.payload?.onlyUserIds?.includes("u1"),
			);
			assert.ok(retry);
		},
	);
});

test("retro scans are skipped when retrospective scanning is disabled", async () => {
	await withMocks(
		{
			cfg: { ...CFG, retrospectiveEnabled: false },
			bans: [],
			detect: async () => {
				throw new Error("should not run");
			},
		},
		async ({ retro, prisma }) => {
			const result = await retro.runRetroScan({
				client: {},
				prisma,
				job: { id: "job-current", guildId: "g1", payload: { guildId: "g1" } },
			});
			assert.equal(result.skipped, true);
		},
	);
});