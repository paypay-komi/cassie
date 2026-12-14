"use strict";

async function getJson(url, { headers = {}, timeoutMs = 8000, method = "GET", body } = {}) {
	const response = await fetch(url, {
		method,
		body,
		headers: {
			"User-Agent": "cassie-bot",
			Accept: "application/json",
			...headers,
		},
		signal: AbortSignal.timeout(timeoutMs),
	});
	const text = await response.text();
	let data = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = null;
	}
	if (!response.ok) {
		const error = new Error(`HTTP ${response.status}`);
		error.status = response.status;
		error.body = data;
		throw error;
	}
	return data;
}

async function readImage(url) {
	const response = await fetch(url, {
		headers: { "User-Agent": "cassie-bot" },
		signal: AbortSignal.timeout(8000),
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const bytes = Buffer.from(await response.arrayBuffer());
	if (bytes.length > 8_000_000) throw new Error("image is too big");
	return bytes;
}

module.exports = { getJson, readImage };
