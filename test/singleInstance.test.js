const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, fork } = require("node:child_process");
const lock = require("../lib/singleInstance");

const ROOT = path.join(__dirname, "..");
const LOCK_MODULE = path.join(ROOT, "lib", "singleInstance.js");

// Preloaded into real sharder.js / bot.js launches. It isolates the lock,
// fakes Discord, and stubs detectors and startup tasks so nothing real runs.
const PRELOAD = `
const fs = require("node:fs");
const path = require("node:path");
const root = process.env.TEST_ROOT;
const lock = require(path.join(root, "lib", "singleInstance.js"));
const ensure = lock.ensureSingleInstance;
lock.ensureSingleInstance = () =>
	ensure({ endpoint: lock.lockEndpoint(process.env.TEST_LOCK_NAME) });

for (const name of ["aiImageDetectorService", "goreDetectorService"]) {
	const service = require(path.join(root, "lib", name + ".js"));
	service.start = () => console.log("TEST detector " + name);
}

const tasks = path.join(root, "startuptasks");
const readdir = fs.readdirSync;
fs.readdirSync = (dir, ...rest) => {
	if (dir === tasks) {
		console.log("TEST startup tasks");
		return [];
	}
	return readdir(dir, ...rest);
};

const { Client, ShardingManager } = require(require.resolve("discord.js", { paths: [root] }));
const spawnShards = ShardingManager.prototype.spawn;
ShardingManager.prototype.spawn = function (opts) {
	return spawnShards.call(this, { ...opts, delay: 0 });
};
const respawnAll = ShardingManager.prototype.respawnAll;
ShardingManager.prototype.respawnAll = function () {
	return respawnAll.call(this, { shardDelay: 0, respawnDelay: 0 });
};
Client.prototype.login = async function () {
	const entry = path.basename(process.argv[1]);
	console.log("TEST login " + entry);
	if (entry === "sharder.js") {
		Object.defineProperty(this.guilds.cache, "size", { value: Number(process.env.TEST_GUILDS || 1) });
		setImmediate(() => this.emit("ready"));
	} else {
		setInterval(() => {}, 1000);
		if (this.shard) process.send({ _ready: true });
		process.on("disconnect", () => process.exit(0));
		const flag = process.env.TEST_RESTART_FLAG;
		if (flag && this.shard && !fs.existsSync(flag)) {
			fs.writeFileSync(flag, "1");
			setTimeout(() => process.send({ type: "restartAll", confirm: { channelId: "1", guildId: "1" } }), 100);
		}
	}
	return "token";
};
Client.prototype.destroy = async function () {};
ShardingManager.prototype.broadcastEval = async () => ["sent"];
`;

function harness(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cassie-lock-"));
	const preload = path.join(dir, "preload.js");
	fs.writeFileSync(preload, PRELOAD);
	const name = `cassie-test-${process.pid}-${Math.random().toString(16).slice(2)}`;
	const children = [];
	t.after(() => {
		for (const child of children) child.kill("SIGKILL");
		fs.rmSync(dir, { recursive: true, force: true });
		if (process.platform !== "win32" && process.platform !== "linux") {
			fs.rmSync(lock.lockEndpoint(name), { force: true });
		}
	});

	function track(child) {
		children.push(child);
		const proc = { child, output: "" };
		child.stdout.on("data", (d) => (proc.output += d));
		child.stderr.on("data", (d) => (proc.output += d));
		proc.exited = new Promise((resolve) => child.once("exit", resolve));
		proc.waitFor = (pattern, count = 1) =>
			new Promise((resolve, reject) => {
				const timer = setTimeout(
					() => reject(new Error(`timed out waiting for ${pattern}:\n${proc.output}`)),
					20000,
				);
				const check = () => {
					if (proc.output.split(pattern).length - 1 >= count) {
						clearTimeout(timer);
						resolve();
					}
				};
				child.stdout.on("data", check);
				child.stderr.on("data", check);
				check();
			});
		return proc;
	}

	function env(extra = {}) {
		const base = { ...process.env };
		delete base[lock.OWNER_ENV];
		delete base.SHARDING_MANAGER;
		delete base.MANAGER_START_TIME;
		return {
			...base,
			DISCORD_TOKEN: "test-token",
			TEST_ROOT: ROOT,
			TEST_LOCK_NAME: name,
			// NODE_OPTIONS treats backslashes as escapes, even on Windows.
			NODE_OPTIONS: `--require "${preload.replaceAll("\\", "/")}"`,
			...extra,
		};
	}

	return {
		dir,
		name,
		endpoint: lock.lockEndpoint(name),
		launch(entry, { nodeArgs = [], extraEnv = {} } = {}) {
			return track(
				spawn(process.execPath, [...nodeArgs, path.join(ROOT, entry)], {
					cwd: ROOT,
					env: env(extraEnv),
				}),
			);
		},
		forkEntry(entry, extraEnv = {}) {
			return track(
				fork(path.join(ROOT, entry), [], {
					cwd: ROOT,
					env: env(extraEnv),
					silent: true,
				}),
			);
		},
	};
}

async function assertRefused(proc, ownerPid) {
	assert.equal(await proc.exited, 1);
	assert.match(proc.output, /Cassie is already running on this machine/);
	if (ownerPid) assert.match(proc.output, new RegExp(`PID ${ownerPid}`));
	assert.doesNotMatch(proc.output, /TEST (login|detector|startup tasks)/);
}

test("Windows uses a named pipe and Linux an abstract socket", () => {
	assert.equal(lock.lockEndpoint("x", "win32"), "\\\\.\\pipe\\x");
	assert.equal(lock.lockEndpoint("x", "linux"), "\0x");
	assert.equal(lock.lockEndpoint("x", "darwin"), "/tmp/x.sock");
});

test("the lock can be released and taken again", async (t) => {
	const h = harness(t);
	const release = await lock.acquireInstanceLock({ endpoint: h.endpoint });
	await release();
	await release();
	const again = await lock.acquireInstanceLock({ endpoint: h.endpoint });
	await again();
});

test("only a direct child of the lock owner counts as a managed shard", () => {
	const shard = { send() {}, ppid: 42, env: { [lock.OWNER_ENV]: "42" } };
	assert.equal(lock.isManagedShard(shard), true);
	assert.equal(lock.isManagedShard({ ...shard, send: undefined }), false);
	assert.equal(lock.isManagedShard({ ...shard, ppid: 7 }), false);
	assert.equal(lock.isManagedShard({ ...shard, env: {} }), false);
});

test("a second sharder exits before detectors or Discord", async (t) => {
	const h = harness(t);
	const first = h.launch("sharder.js");
	await first.waitFor("TEST login bot.js");
	await assertRefused(h.launch("sharder.js"), first.child.pid);
	assert.equal(first.child.exitCode, null);
});

test("direct bot.js and sharder.js launches block each other", async (t) => {
	const h = harness(t);
	const manager = h.launch("sharder.js");
	await manager.waitFor("TEST login bot.js");
	await assertRefused(h.launch("bot.js"), manager.child.pid);
	manager.child.kill("SIGKILL");
	await manager.exited;

	const direct = h.launch("bot.js");
	await direct.waitFor("TEST login bot.js");
	await assertRefused(h.launch("sharder.js"), direct.child.pid);
	await assertRefused(h.launch("bot.js"), direct.child.pid);
});

test("an --inspect launch and a plain launch block each other", async (t) => {
	const h = harness(t);
	const inspect = { nodeArgs: ["--inspect=127.0.0.1:0"] };
	const plain = h.launch("sharder.js");
	await plain.waitFor("TEST login bot.js");
	await assertRefused(h.launch("sharder.js", inspect), plain.child.pid);
	plain.child.kill("SIGKILL");
	await plain.exited;

	const inspected = h.launch("sharder.js", inspect);
	await inspected.waitFor("TEST login bot.js");
	await assertRefused(h.launch("sharder.js"), inspected.child.pid);
});

test("a supervised bot.js with an IPC channel still takes the lock", async (t) => {
	const h = harness(t);
	const first = h.launch("sharder.js");
	await first.waitFor("TEST login bot.js");
	// Like PM2: forked with IPC, and even carrying a stale owner marker.
	await assertRefused(
		h.forkEntry("bot.js", { [lock.OWNER_ENV]: String(first.child.pid) }),
		first.child.pid,
	);
});

test("multiple shards start and survive a restart under one manager", async (t) => {
	const h = harness(t);
	const manager = h.launch("sharder.js", {
		extraEnv: {
			TEST_GUILDS: "9000",
			TEST_RESTART_FLAG: path.join(h.dir, "restarted"),
		},
	});
	await manager.waitFor("[Shard 0/1] Ready", 2);
	await manager.waitFor("[Shard 1/1] Ready", 2);
	assert.doesNotMatch(manager.output, /already running/);
	await assertRefused(h.launch("sharder.js"), manager.child.pid);
});

test("a crashed owner leaves no stale lock behind", async (t) => {
	const h = harness(t);
	const owner = spawn(
		process.execPath,
		[
			"-e",
			`require(${JSON.stringify(LOCK_MODULE)}).acquireInstanceLock({ endpoint: ${JSON.stringify(h.endpoint)} }).then(() => { console.log("held"); setInterval(() => {}, 1000); });`,
		],
	);
	t.after(() => owner.kill("SIGKILL"));
	await new Promise((resolve) => owner.stdout.once("data", resolve));
	await assert.rejects(lock.acquireInstanceLock({ endpoint: h.endpoint }), {
		code: "CASSIE_ALREADY_RUNNING",
		pid: owner.pid,
	});
	const gone = new Promise((resolve) => owner.once("exit", resolve));
	owner.kill("SIGKILL");
	await gone;
	const release = await lock.acquireInstanceLock({ endpoint: h.endpoint });
	await release();
});

test("a stale Unix socket file is reclaimed", { skip: process.platform === "win32" }, async (t) => {
	const h = harness(t);
	const endpoint = path.join(h.dir, "stale.sock");
	const owner = spawn(process.execPath, [
		"-e",
		`require("net").createServer().listen(${JSON.stringify(endpoint)}, () => console.log("held"));`,
	]);
	t.after(() => owner.kill("SIGKILL"));
	await new Promise((resolve) => owner.stdout.once("data", resolve));
	const gone = new Promise((resolve) => owner.once("exit", resolve));
	owner.kill("SIGKILL");
	await gone;
	assert.ok(fs.existsSync(endpoint));
	const release = await lock.acquireInstanceLock({ endpoint });
	await release();
});

test("npm start still launches sharder.js", () => {
	const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
	assert.match(pkg.scripts.start, /node sharder\.js$/);
});
