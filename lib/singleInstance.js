// Keeps a single Cassie instance running per machine.
//
// The lock is an OS-owned IPC endpoint held open by the running process:
//   - Windows: a named pipe (\\.\pipe\...)
//   - Linux:   an abstract Unix socket
//   - others:  a Unix socket file, with stale-socket recovery
// The OS frees the endpoint whenever the owner exits, including crashes and
// forced kills, so there is no PID file that can go stale or be fooled by
// PID reuse. The owner's PID is only reported for diagnostics.
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const DEFAULT_NAME = "cassie-bot-single-instance";
// Set by sharder.js so the shards it forks know their manager holds the lock.
const OWNER_ENV = "CASSIE_INSTANCE_OWNER_PID";
const PROBE_TIMEOUT_MS = 1000;

let held = null;

function lockEndpoint(name = DEFAULT_NAME, platform = process.platform) {
	if (platform === "win32") return `\\\\.\\pipe\\${name}`;
	if (platform === "linux") return `\0${name}`;
	// /tmp is shared by every user; os.tmpdir() is per-user on macOS.
	return path.posix.join("/tmp", `${name}.sock`);
}

function isFileSocket(endpoint) {
	return !endpoint.startsWith("\0") && !endpoint.startsWith("\\\\.\\pipe\\");
}

function listen(endpoint) {
	return new Promise((resolve, reject) => {
		const server = net.createServer((socket) => {
			socket.on("error", () => {});
			socket.end(String(process.pid));
		});
		const onError = (err) => reject(err);
		server.once("error", onError);
		server.listen(endpoint, () => {
			server.off("error", onError);
			server.on("error", () => {});
			// Never keep the process alive just because the lock exists.
			server.unref();
			resolve(server);
		});
	});
}

// Asks the current owner for its PID. Resolves { alive, pid }.
function probe(endpoint) {
	return new Promise((resolve) => {
		const socket = net.connect(endpoint);
		let data = "";
		let connected = false;
		let settled = false;
		const done = (alive) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			socket.destroy();
			const pid = /^\d+$/.test(data.trim()) ? Number(data.trim()) : null;
			resolve({ alive, pid });
		};
		// A busy or paused (e.g. debugger-stopped) owner still holds the lock.
		const timer = setTimeout(() => done(true), PROBE_TIMEOUT_MS);
		socket.setEncoding("utf8");
		socket.once("connect", () => {
			connected = true;
		});
		socket.on("data", (chunk) => {
			data += chunk;
		});
		socket.once("end", () => done(true));
		socket.once("close", () => done(connected));
		socket.once("error", (err) => {
			const gone = err.code === "ECONNREFUSED" || err.code === "ENOENT";
			done(connected || !gone);
		});
	});
}

function alreadyRunning(pid) {
	const err = new Error("Cassie is already running on this machine");
	err.code = "CASSIE_ALREADY_RUNNING";
	err.pid = pid;
	return err;
}

// Takes the machine-wide lock. Rejects with code CASSIE_ALREADY_RUNNING when
// another process holds it. Resolves to a release() function.
async function acquireInstanceLock({ endpoint = lockEndpoint() } = {}) {
	if (held) return held.release;

	let server;
	try {
		server = await listen(endpoint);
	} catch (err) {
		// Windows reports EACCES when the pipe belongs to another account.
		if (err.code !== "EADDRINUSE" && err.code !== "EACCES") throw err;

		const owner = await probe(endpoint);
		if (owner.alive) throw alreadyRunning(owner.pid);

		// The owner vanished between attempts, or a socket file was left over.
		if (isFileSocket(endpoint)) fs.rmSync(endpoint, { force: true });
		try {
			server = await listen(endpoint);
		} catch (retryErr) {
			if (retryErr.code === "EADDRINUSE" || retryErr.code === "EACCES") {
				throw alreadyRunning((await probe(endpoint)).pid);
			}
			throw retryErr;
		}
	}

	const release = () =>
		new Promise((resolve) => {
			if (held?.server !== server) return resolve();
			held = null;
			server.close(() => resolve());
		});
	held = { server, release };
	return release;
}

// Marks shards forked from this process as covered by this process's lock.
function markShardOwner(env = process.env) {
	env[OWNER_ENV] = String(process.pid);
}

// True only for a direct child of the sharder that holds the lock. Requiring
// the parent PID match keeps a direct bot.js launch (PowerShell, PM2, a
// terminal) from being mistaken for a shard.
function isManagedShard(proc = process) {
	return (
		typeof proc.send === "function" &&
		proc.env[OWNER_ENV] === String(proc.ppid)
	);
}

// Entry-point helper: takes the lock or logs why and exits the process.
async function ensureSingleInstance(options = {}) {
	try {
		return await acquireInstanceLock(options);
	} catch (err) {
		if (err.code === "CASSIE_ALREADY_RUNNING") {
			const who = err.pid ? ` (PID ${err.pid})` : "";
			console.error(
				`[SingleInstance] Cassie is already running on this machine${who}. ` +
					"Exiting without starting a second copy. Stop the running instance first if you want to restart it.",
			);
		} else {
			console.error(
				`[SingleInstance] Could not take the single-instance lock: ${err.message}. Exiting.`,
			);
		}
		process.exit(1);
	}
}

module.exports = {
	DEFAULT_NAME,
	OWNER_ENV,
	lockEndpoint,
	acquireInstanceLock,
	ensureSingleInstance,
	markShardOwner,
	isManagedShard,
};
