const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const residency = require("../lib/ollamaKeepAlive");

const GiB = 1024 ** 3;

async function fakeOllama(t, { loaded = [], installed = [] } = {}) {
	const requests = [];
	const server = http.createServer((req, res) => {
		let raw = "";
		req.on("data", (chunk) => (raw += chunk));
		req.on("end", () => {
			requests.push({ path: req.url, body: raw ? JSON.parse(raw) : null });
			const models = req.url === "/api/ps" ? loaded : req.url === "/api/tags" ? installed : [];
			res.setHeader("Content-Type", "application/json");
			res.end(JSON.stringify({ models }));
		});
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => server.close());
	return { base: `http://127.0.0.1:${server.address().port}`, requests };
}

function withGpu(t) {
	const saved = process.env.CASSIE_GPU;
	process.env.CASSIE_GPU = "3060";
	t.after(() => {
		if (saved === undefined) delete process.env.CASSIE_GPU;
		else process.env.CASSIE_GPU = saved;
	});
}

const deps = (vram, ram) => ({
	waitForDetector: async () => {},
	freeVram: async () => vram,
	freeRam: () => ram,
});

test("keep_alive is unchanged without CASSIE_GPU", () => {
	assert.equal(residency.ollamaKeepAlive("0s", { OLLAMA_KEEP_ALIVE: "10m" }), "0s");
	assert.equal(residency.ollamaKeepAlive("10m", {}), "10m");
});

test("CASSIE_GPU holds models regardless of OLLAMA_KEEP_ALIVE", () => {
	assert.equal(residency.ollamaKeepAlive("0s", { CASSIE_GPU: "3060", OLLAMA_KEEP_ALIVE: "0s" }), -1);
	assert.equal(residency.ollamaKeepAlive("0s", { CASSIE_GPU: "3060", CASSIE_GPU_KEEP_ALIVE: "4h" }), "4h");
});

test("holds a model with limited spill and RAM headroom", async (t) => {
	withGpu(t);
	const ollama = await fakeOllama(t, { installed: [{ name: "qwen3.5:9b", size: 6.6 * GiB }] });
	const url = `${ollama.base}/api/chat`;
	assert.equal(await residency.residencyKeepAlive(url, "qwen3.5:9b", "0s", deps(5 * GiB, 16 * GiB)), -1);
	assert.equal(await residency.residencyKeepAlive(url, "qwen3.5:9b", "0s", deps(5 * GiB, 6 * GiB)), "0s");
	assert.equal(await residency.residencyKeepAlive(url, "qwen3.5:9b", "0s", deps(1 * GiB, 32 * GiB)), "0s");
});

test("uses the measured spill of a loaded model", async (t) => {
	withGpu(t);
	const ollama = await fakeOllama(t, {
		loaded: [{ name: "qwen3:8b", size: 6 * GiB, size_vram: 4.5 * GiB }],
	});
	assert.equal(await residency.residencyKeepAlive(ollama.base, "qwen3:8b", "0s", deps(0, 8 * GiB)), -1);
	assert.equal(await residency.residencyKeepAlive(ollama.base, "qwen3:8b", "0s", deps(0, 2 * GiB)), "0s");
});

test("releaseOllamaModels unloads each resident model", async (t) => {
	const ollama = await fakeOllama(t, { loaded: [{ name: "qwen3:8b" }] });
	assert.deepEqual(await residency.releaseOllamaModels({ base: ollama.base }), ["qwen3:8b"]);
	assert.deepEqual(ollama.requests.at(-1), {
		path: "/api/generate",
		body: { model: "qwen3:8b", keep_alive: 0 },
	});
});
