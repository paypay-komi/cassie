// Route-level validation for the levels, counting, echo chamber, starboard,
// and voicemaster dashboard APIs.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const DB_PATH = require.resolve(path.join(ROOT, "db", "index.js"));
const GUARD_PATH = require.resolve(path.join(ROOT, "lib", "guildGuard.js"));

function loadRoute(name, prisma) {
	const routePath = require.resolve(path.join(ROOT, "routes", "api", "data", `${name}.js`));
	const stubs = {
		[DB_PATH]: { prisma },
		[GUARD_PATH]: { requireGuildAccess: async () => ({ ok: true }) },
	};
	const previous = Object.keys(stubs).map((key) => [key, require.cache[key]]);
	for (const [key, exports] of Object.entries(stubs)) {
		require.cache[key] = { id: key, filename: key, loaded: true, exports };
	}
	delete require.cache[routePath];
	const route = require(routePath);
	delete require.cache[routePath];
	for (const [key, entry] of previous) {
		if (entry) require.cache[key] = entry;
		else delete require.cache[key];
	}
	return route;
}

async function call(route, body, client = {}) {
	const res = {
		statusCode: 200,
		status(code) { this.statusCode = code; return this; },
		json(payload) { this.body = payload; return this; },
	};
	await route.handler({ session: { user: { id: "u1" } }, body: { guildId: "g1", ...body }, app: { locals: { client } } }, res);
	return res;
}

function recorder(result = {}) {
	const calls = [];
	const model = new Proxy({}, {
		get: (_, method) => async (args) => {
			calls.push({ method, args });
			return typeof result === "function" ? result(method, args) : result;
		},
	});
	return { calls, model };
}

test("levels APIs reject invalid multipliers and levels", async () => {
	const update = loadRoute("guild-levels-update", { levelConfig: recorder().model });
	for (const value of [0, -1, "", null, "abc"]) {
		assert.equal((await call(update, { config: { textMultiplier: value } })).statusCode, 400);
		assert.equal((await call(update, { config: { voiceMultiplier: value } })).statusCode, 400);
	}
	assert.equal((await call(update, { config: { textMultiplier: 0.5 } })).statusCode, 200);

	const mult = loadRoute("guild-levels-multiplier", { levelMultiplier: recorder().model });
	const target = { action: "add", targetId: "c1", targetType: "channel" };
	assert.equal((await call(mult, { ...target, multiplier: 0 })).statusCode, 400);
	assert.equal((await call(mult, { ...target, multiplier: "x" })).statusCode, 400);
	assert.equal((await call(mult, { ...target, multiplier: 2 })).statusCode, 200);

	const rewards = recorder();
	const reward = loadRoute("guild-levels-role-rewards", { levelRoleReward: rewards.model });
	for (const level of [0, -2, 1.5, null]) {
		assert.equal((await call(reward, { action: "add", roleId: "r1", level })).statusCode, 400);
	}
	assert.equal((await call(reward, { action: "add", roleId: "r1", level: 5 })).statusCode, 200);
	assert.deepEqual(rewards.calls[0], { method: "deleteMany", args: { where: { guildId: "g1", roleId: "r1" } } });
});

test("counting API validates cooldown, current count, and high score", async () => {
	const counting = recorder((_, args) => ({ currentCount: 0n, highScore: 0n, ...args.update }));
	const route = loadRoute("guild-counting-update", { countingConfig: counting.model });
	for (const config of [{ cooldownMs: -1 }, { cooldownMs: 60001 }, { cooldownMs: 1.5 }, { currentCount: -1 }, { highScore: 2.5 }, { highScore: null }]) {
		assert.equal((await call(route, { config })).statusCode, 400);
	}
	const res = await call(route, { config: { cooldownMs: 60000, currentCount: "42", highScore: 0 } });
	assert.equal(res.statusCode, 200);
	assert.equal(res.body.config.currentCount, "42");
});

test("echo chamber API keeps fractional chance and rejects blanks", async () => {
	const echo = recorder({ id: "e1" });
	const route = loadRoute("guild-echo-chamber-update", { echoChannel: echo.model });
	assert.equal((await call(route, { channelId: "c1", settings: { echoChance: 12.5 } })).statusCode, 200);
	assert.equal(echo.calls.at(-1).args.data.echoChance, 12.5);
	assert.equal((await call(route, { channelId: "c1", settings: { echoDelayMin: "" } })).statusCode, 400);
});

test("starboard API protects existing boards and cleans up entries", async () => {
	const boards = recorder({ id: "b1" });
	const entries = recorder();
	const route = loadRoute("guild-starboard-update", { starboard: boards.model, starboardEntry: entries.model });
	assert.equal((await call(route, { emoji: "⭐", action: "create", config: { channelId: "c1" } })).statusCode, 409);
	for (const threshold of [0, -1, 1.5, ""]) {
		assert.equal((await call(route, { emoji: "⭐", config: { channelId: "c1", threshold } })).statusCode, 400);
	}
	assert.equal((await call(route, { emoji: "⭐", config: { channelId: "c2" } })).statusCode, 200);
	assert.deepEqual(boards.calls.at(-1).args.update, { channelId: "c2" });
	assert.equal((await call(route, { emoji: "⭐", action: "delete" })).statusCode, 200);
	assert.deepEqual(entries.calls[0], { method: "deleteMany", args: { where: { starboardId: "b1" } } });
});

test("voicemaster APIs enforce limits and keep unchanged hub names", async () => {
	const channel = { id: "v1", type: 2, name: "Lobby", renames: 0, async setName(name) { this.renames += 1; this.name = name; } };
	const guild = { id: "g1", maximumBitrate: 128000, channels: { fetch: async () => channel, cache: new Map() } };
	const client = { guilds: { cache: new Map([["g1", guild]]), fetch: async () => guild } };

	const update = loadRoute("guild-voicemaster-update", { voiceMasterConfig: recorder().model });
	assert.equal((await call(update, { config: { defaultBitrate: 129 } }, client)).statusCode, 400);
	assert.equal((await call(update, { config: { defaultBitrate: 7 } }, client)).statusCode, 400);
	assert.equal((await call(update, { config: { defaultBitrate: 128 } }, client)).statusCode, 200);
	assert.equal((await call(update, { config: { defaultName: " " } }, client)).statusCode, 400);
	assert.equal((await call(update, { config: { defaultName: "x".repeat(101) } }, client)).statusCode, 400);
	assert.equal((await call(update, { config: { defaultName: "{user}" } }, client)).statusCode, 200);

	const vm = require(path.join(ROOT, "lib", "voiceMaster.js"));
	const original = vm.refreshPanel;
	vm.refreshPanel = async () => ({ ok: true });
	try {
		const hubs = recorder((method, args) => (method === "findUnique" ? null : args.data));
		const route = loadRoute("guild-voicemaster-hubs", { voiceMasterHub: hubs.model });
		const kept = await call(route, { action: "add", channelId: "v1" }, client);
		assert.equal(kept.body.hub.name, "Lobby");
		assert.equal(channel.renames, 0);
		const renamed = await call(route, { action: "add", channelId: "v1", name: "Join" }, client);
		assert.equal(renamed.body.hub.name, "Join");
		assert.equal(channel.renames, 1);
	} finally {
		vm.refreshPanel = original;
	}
});
