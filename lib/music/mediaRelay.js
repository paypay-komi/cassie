"use strict";

const http = require("http");
const crypto = require("crypto");
const { fetchPublic } = require("./resolve");

// YouTube throttles one long request, so read upstream in pieces.
const CHUNK_BYTES = 8 * 1024 * 1024;

const sources = new Map();
let server = null;
let listening = null;

function upstreamHeaders(source, range) {
	const headers = {};
	for (const [key, value] of Object.entries(source.headers || {})) {
		if (typeof value === "string" && !/^(range|host|accept-encoding|cookie)$/i.test(key)) headers[key] = value;
	}
	// Keep byte offsets meaningful.
	headers["accept-encoding"] = "identity";
	if (range) headers.range = range;
	return headers;
}

async function pipeBody(body, res) {
	for await (const chunk of body) {
		if (res.destroyed) return false;
		if (!res.write(chunk)) {
			await new Promise((resolve) => {
				const done = () => {
					res.off("drain", done);
					res.off("close", done);
					resolve();
				};
				res.on("drain", done);
				res.on("close", done);
			});
		}
	}
	return !res.destroyed;
}

async function relay(source, req, res) {
	const controller = new AbortController();
	res.on("close", () => controller.abort());
	const signal = controller.signal;

	const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
	let start = match ? Number(match[1]) : 0;
	const wantedEnd = match && match[2] ? Number(match[2]) : Infinity;
	const chunkEnd = (from) => Math.min(wantedEnd, from + CHUNK_BYTES - 1);

	let upstream = await fetchPublic(source.url, { headers: upstreamHeaders(source, `bytes=${start}-${chunkEnd(start)}`), signal });
	if (!upstream.ok || !upstream.body) {
		upstream.body?.cancel().catch(() => {});
		res.writeHead(upstream.status === 416 ? 416 : 502).end();
		return;
	}

	const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(upstream.headers.get("content-range") || "");
	if (upstream.status !== 206 || !range) {
		// The host ignores ranges, so pass the whole file through.
		const headers = { "content-type": "application/octet-stream" };
		const length = upstream.headers.get("content-length");
		if (length && !upstream.headers.get("content-encoding")) headers["content-length"] = length;
		res.writeHead(200, headers);
		await pipeBody(upstream.body, res);
		res.end();
		return;
	}

	const total = Number(range[3]);
	const end = Math.min(wantedEnd, total - 1);
	const headers = { "content-type": "application/octet-stream", "accept-ranges": "bytes", "content-length": String(end - start + 1) };
	if (match) headers["content-range"] = `bytes ${start}-${end}/${total}`;
	res.writeHead(match ? 206 : 200, headers);

	for (;;) {
		const current = /^bytes (\d+)-(\d+)\//.exec(upstream.headers.get("content-range") || "");
		if (upstream.status !== 206 || !current || Number(current[1]) !== start) throw new Error("Unexpected upstream range");
		if (!(await pipeBody(upstream.body, res))) return;
		start = Number(current[2]) + 1;
		if (start > end) break;
		upstream = await fetchPublic(source.url, { headers: upstreamHeaders(source, `bytes=${start}-${chunkEnd(start)}`), signal });
		if (!upstream.body) throw new Error("Empty upstream response");
	}
	res.end();
}

async function ensureServer() {
	if (!listening) {
		server = http.createServer((req, res) => {
			const source = sources.get(String(req.url || "").slice(1));
			if (!source || req.method !== "GET") {
				res.writeHead(404).end();
				return;
			}
			relay(source, req, res).catch(() => {
				if (res.headersSent) res.destroy();
				else res.writeHead(502).end();
			});
		});
		listening = new Promise((resolve, reject) => {
			server.once("error", reject);
			server.listen(0, "127.0.0.1", () => {
				server.unref();
				resolve();
			});
		});
	}
	await listening;
	return server.address().port;
}

/**
 * Expose one remote media file on loopback so FFmpeg can seek in it while
 * Node does the HTTPS fetching and the public-address checks.
 */
async function openRelay(url, headers) {
	const port = await ensureServer();
	const id = crypto.randomBytes(16).toString("hex");
	sources.set(id, { url, headers });
	return {
		url: `http://127.0.0.1:${port}/${id}`,
		close: () => sources.delete(id),
	};
}

module.exports = { openRelay };
