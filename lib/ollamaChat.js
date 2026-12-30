/**
 * Shared local Ollama chat helper.
 * Cold-loading a ~9B model can take longer than undici's default headers
 * timeout, so we stretch those. keep_alive defaults to 0s so VRAM frees the
 * instant a reply finishes (override with OLLAMA_KEEP_ALIVE if you want warm).
 * With CASSIE_GPU set, models stay loaded instead (see lib/ollamaKeepAlive.js).
 */
const { Agent, fetch: undiciFetch } = require("undici");
const { normalizeKeepAlive, residencyKeepAlive } = require("./ollamaKeepAlive");

const DEFAULT_URL = process.env.OLLAMA_URL || "http://localhost:11434/api/chat";
// Unload from VRAM as soon as the response completes (0s). Set
// OLLAMA_KEEP_ALIVE (e.g. 10m or -1) only if you want the model kept warm.
const DEFAULT_KEEP_ALIVE = normalizeKeepAlive(
	process.env.OLLAMA_KEEP_ALIVE,
	"0s",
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
	keep_alive = undefined,
	think = false,
	url = DEFAULT_URL,
}) {
	const body = {
		model,
		keep_alive:
			keep_alive === undefined
				? await residencyKeepAlive(url, model, DEFAULT_KEEP_ALIVE)
				: normalizeKeepAlive(keep_alive, DEFAULT_KEEP_ALIVE),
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
