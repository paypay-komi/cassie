const TIMEOUT_MS = 8000;

async function fetchJson(url, { fetchImpl, method = "GET", body, timeoutMs = TIMEOUT_MS } = {}) {
	const fetchFn = fetchImpl || global.fetch;
	const res = await fetchFn(url, {
		method,
		body,
		signal: AbortSignal.timeout(timeoutMs),
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"User-Agent": "CassieDiscordBot",
		},
	});
	if (!res.ok) {
		const error = new Error(`HTTP ${res.status}`);
		error.status = res.status;
		throw error;
	}
	return res.json();
}

module.exports = { fetchJson, TIMEOUT_MS };
