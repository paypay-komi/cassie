// Local AI-generated image detector HTTP service.
// Runs fully offline: SMOGY (Swin) ONNX via transformers.js (ONNX Runtime).
// Contract matches the bot: GET /health, POST /detect { image, crops } ->
// { probability, percent, label, model }.
import http from "node:http";
import { pipeline, RawImage } from "@huggingface/transformers";

const MODEL =
	process.env.AI_IMAGE_LOCAL_MODEL ||
	"onnx-community/SMOGY-Ai-images-detector-ONNX";
const HOST = process.env.AI_IMAGE_HOST || "127.0.0.1";
const PORT = Number.parseInt(process.env.AI_IMAGE_API_PORT, 10) || 8091;
const MAX_BODY = 30 * 1024 * 1024;

let classifierPromise = null;
function classifier() {
	if (!classifierPromise) {
		classifierPromise = pipeline("image-classification", MODEL, {
			dtype: "q8",
		});
	}
	return classifierPromise;
}

function aiScore(output) {
	const map = {};
	for (const item of output) {
		map[String(item.label).toLowerCase()] = item.score;
	}
	return map.ai ?? map.artificial ?? map.fake ?? null;
}

function readBody(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > MAX_BODY) {
				reject(new Error("payload too large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => resolve(Buffer.concat(chunks)));
		req.on("error", reject);
	});
}

const server = http.createServer(async (req, res) => {
	const send = (status, payload) => {
		const body = JSON.stringify(payload);
		res.writeHead(status, {
			"Content-Type": "application/json",
			"Content-Length": Buffer.byteLength(body),
		});
		res.end(body);
	};

	try {
		if (
			req.method === "GET" &&
			(req.url === "/health" || req.url === "/healthz")
		) {
			return send(200, { ok: true, model: MODEL });
		}

		if (
			req.method !== "POST" ||
			(req.url !== "/detect" && req.url !== "/v1/detect")
		) {
			return send(404, { error: "not found" });
		}

		const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
		const encoded = String(body.image || "").replace(/^data:[^,]+,/, "");
		if (!encoded) return send(400, { error: "missing image" });

		const buffer = Buffer.from(encoded, "base64");
		if (!buffer.length) return send(400, { error: "empty image" });

		const image = await RawImage.fromBlob(
			new Blob([buffer], { type: "image/png" }),
		);
		const output = await (await classifier())(image);
		const probability = aiScore(output);
		if (probability === null) {
			return send(500, { error: "model returned no ai label" });
		}

		return send(200, {
			probability,
			percent: Math.round(probability * 100),
			label: probability >= 0.5 ? "ai" : "real",
			model: MODEL,
		});
	} catch (error) {
		console.error(error);
		return send(500, { error: String((error && error.message) || error) });
	}
});

server.listen(PORT, HOST, () => {
	console.error(`[ai-image] listening on http://${HOST}:${PORT} (${MODEL})`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, () => {
		server.close(() => process.exit(0));
	});
}
