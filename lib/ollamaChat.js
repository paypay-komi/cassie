/**
 * Shared local Ollama chat helper.
 * Cold-loading a ~9B model can take longer than undici's default headers
 * timeout, and keep_alive:0s unloads after every call so the next request
 * pays that cost again (and can race unload → HeadersTimeoutError).
 */
const { Agent, fetch: undiciFetch } = require("undici");

const DEFAULT_URL = process.env.OLLAMA_URL || "http://localhost:11434/api/chat";
/**
 * Normalize Ollama keep_alive.
 * Env often has OLLAMA_KEEP_ALIVE=-1 (forever). Ollama accepts numeric -1, but
 * the string "-1" errors with `missing unit in duration`. Duration strings
 * like "10m" / "0s" are fine as strings.
 * @param {string|number|undefined|null} raw
 * @param {string|number} fallback
 */
function normalizeKeepAlive(raw, fallback = "10m") {
	if (raw === undefined || raw === null || raw === "") return fallback;
	if (typeof raw === "number" && Number.isFinite(raw)) return raw;
	const s = String(raw).trim();
	if (s === "-1") return -1;
	if (/^\d+$/.test(s)) return Number(s);
	if (/^-?\d+(\.\d+)?(ns|us|µs|ms|s|m|h)$/i.test(s)) return s;
	return fallback;
}

// Keep the shared chat model warm between c.chat / c.ba — VRAM tradeoff vs timeouts.
// Prefer a finite warm window over forever unless env explicitly asks for -1.
const DEFAULT_KEEP_ALIVE = normalizeKeepAlive(
	process.env.OLLAMA_KEEP_ALIVE,
	"10m",
);
// Allow slow GPU/CPU loads without undici aborting before the first byte.
const HEADERS_TIMEOUT_MS = Number(process.env.OLLAMA_HEADERS_TIMEOUT_MS) || 600_000;
const BODY_TIMEOUT_MS = Number(process.env.OLLAMA_BODY_TIMEOUT_MS) || 600_000;
const CONNECT_TIMEOUT_MS = Number(process.env.OLLAMA_CONNECT_TIMEOUT_MS) || 30_000;

const ollamaAgent = new Agent({
	headersTimeout: HEADERS_TIMEOUT_MS,
	bodyTimeout: BODY_TIMEOUT_MS,
	connectTimeout: CONNECT_TIMEOUT_MS,
});

/**
 * @param {object} opts
 * @param {string} opts.model
 * @param {object[]} opts.messages
 * @param {boolean} [opts.stream]
 * @param {object|null} [opts.tools]
 * @param {object} [opts.options]
 * @param {string|number} [opts.keep_alive]
 * @param {boolean} [opts.think] - qwen3.5+ reasoning; false = answer in message.content
 * @param {string} [opts.url]
 * @returns {Promise<Response>}
 */
async function ollamaChat({
	model,
	messages,
	stream = false,
	tools = null,
	options = undefined,
	keep_alive = DEFAULT_KEEP_ALIVE,
	think = false,
	url = DEFAULT_URL,
}) {
	const body = {
		model,
		keep_alive: normalizeKeepAlive(keep_alive, DEFAULT_KEEP_ALIVE),
		messages,
		stream,
	};
	// qwen3.5 defaults to a long "thinking" channel; Discord streamers only
	// read message.content, so leave think off unless a caller opts in.
	if (think !== undefined) body.think = think;
	if (tools) body.tools = tools;
	if (options) body.options = options;

	const response = await undiciFetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		dispatcher: ollamaAgent,
	});

	if (!response.ok) {
		let detail = "";
		try {
			detail = (await response.text()).slice(0, 200);
		} catch {
			/* ignore */
		}
		const err = new Error(
			`Ollama failed: ${response.status} ${response.statusText}${detail ? ` — ${detail}` : ""}`,
		);
		err.status = response.status;
		throw err;
	}

	return response;
}

/** True when undici / Node timed out waiting on Ollama headers or body. */
function isOllamaTimeoutError(err) {
	if (!err) return false;
	const name = err.name || err.cause?.name || "";
	const code = err.code || err.cause?.code || "";
	const msg = String(err.message || err.cause?.message || "");
	return (
		name === "HeadersTimeoutError" ||
		name === "BodyTimeoutError" ||
		name === "ConnectTimeoutError" ||
		code === "UND_ERR_HEADERS_TIMEOUT" ||
		code === "UND_ERR_BODY_TIMEOUT" ||
		code === "UND_ERR_CONNECT_TIMEOUT" ||
		/headers timeout|body timeout|connect timeout/i.test(msg) ||
		(msg === "fetch failed" &&
			/HeadersTimeout|BodyTimeout|ConnectTimeout/i.test(
				String(err.cause?.stack || err.cause || ""),
			))
	);
}

function ollamaUserFacingError(err) {
	if (isOllamaTimeoutError(err)) {
		return "The local AI is taking too long to wake up (model load or unload). Give it a moment and try again.";
	}
	return "Streaming failed. Check Ollama and try again.";
}

module.exports = {
	DEFAULT_URL,
	DEFAULT_KEEP_ALIVE,
	normalizeKeepAlive,
	ollamaChat,
	isOllamaTimeoutError,
	ollamaUserFacingError,
	ollamaAgent,
};
