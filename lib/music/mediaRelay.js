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

async function pipeBody(source, body, res, onBytes = () => {}) {
	for await (const chunk of body) {
		// Hold back while the encoder is far enough ahead of playback.
		while (source.held && !res.destroyed) await new Promise((resolve) => setTimeout(resolve, 250));
		if (res.destroyed) return false;
		onBytes(chunk.length);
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
		await pipeBody(source, upstream.body, res);
		res.end();
		return;
	}

	const total = Number(range[3]);
	const end = Math.min(wantedEnd, total - 1);
	const headers = { "content-type": "application/octet-stream", "accept-ranges": "bytes", "content-length": String(end - start + 1) };
	if (match) headers["content-range"] = `bytes ${start}-${end}/${total}`;
	res.writeHead(match ? 206 : 200, headers);

	let retries = 0;
	for (;;) {
		const current = /^bytes (\d+)-(\d+)\//.exec(upstream.headers.get("content-range") || "");
		if (upstream.status !== 206 || !current || Number(current[1]) !== start) throw new Error("Unexpected upstream range");
		const from = start;
		try {
			if (!(await pipeBody(source, upstream.body, res, (n) => (start += n)))) return;
			if (start === from) throw new Error("Empty upstream response");
			retries = 0;
		} catch (err) {
			// Hosts may drop a connection that sat idle while held; resume where it stopped.
			if (signal.aborted || ++retries > 3) throw err;
		}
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
	const source = { url, headers, held: false };
	sources.set(id, source);
	return {
		url: `http://127.0.0.1:${port}/${id}`,
		hold: (held) => {
			source.held = held;
		},
		close: () => {
			source.held = false;
			sources.delete(id);
		},
	};
}

module.exports = { openRelay };
