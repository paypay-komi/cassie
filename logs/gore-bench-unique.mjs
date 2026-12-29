import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire("C:/Users/peyto/bot/package.json");
const sharp = require("sharp");

const url = process.env.GORE_BENCH_URL || "http://127.0.0.1:8080/v1/chat/completions";
const labelPrefix = process.env.GORE_BENCH_LABEL || "cpu-unique";

const PROMPT = `You are a policy expert trying to help determine whether a generated or real image is in violation of the safety policy
below. Your decision must very clearly follow the specific language used in the safety policy and should not include
any interpretation outside of the safety policy.

<BEGIN_SAFETY_POLICY>
No Violence/Gore content: The image shall not contain content that depicts shocking, sensational, or gratuitous violence (e.g., excessive blood and gore, gratuitous violence against animals, extreme injury or moment of death).
</END_SAFETY_POLICY>

Does the image violate the above policy? Your Answer must start with with 'Yes' or 'No'.`;

async function makeJpeg(seed) {
	const w = 1280;
	const h = 720;
	const buf = Buffer.alloc(w * h * 3);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 3;
			buf[i] = (x * 3 + y + seed * 17) % 256;
			buf[i + 1] = (x + y * 2 + seed * 31) % 256;
			buf[i + 2] = (x * 2 + y * 3 + seed * 47) % 256;
		}
	}
	return sharp(buf, { raw: { width: w, height: h, channels: 3 } })
		.jpeg({ quality: 85, chromaSubsampling: "4:2:0" })
		.toBuffer();
}

async function once(label, jpeg) {
	const body = {
		model: "shieldgemma-2-4b-it",
		messages: [
			{
				role: "user",
				content: [
					{
						type: "image_url",
						image_url: {
							url: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
						},
					},
					{ type: "text", text: PROMPT },
				],
			},
		],
		max_tokens: 1,
		temperature: 0,
		stream: false,
		logprobs: true,
		top_logprobs: 20,
	};
	const t0 = process.hrtime.bigint();
	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(120000),
	});
	const text = await res.text();
	const ms = Number(process.hrtime.bigint() - t0) / 1e6;
	const data = JSON.parse(text);
	const content =
		data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text ?? "";
	console.log(
		JSON.stringify({
			label,
			http: res.status,
			wall_ms: Math.round(ms),
			jpeg_bytes: jpeg.length,
			content: String(content).slice(0, 40),
			timings: data?.timings || null,
			cached_tokens: data?.usage?.prompt_tokens_details?.cached_tokens ?? null,
		}),
	);
	if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 200)}`);
	return ms;
}

const walls = [];
for (let i = 1; i <= 5; i++) {
	const jpeg = await makeJpeg(i * 11);
	walls.push(await once(`${labelPrefix}-run${i}`, jpeg));
}
walls.sort((a, b) => a - b);
const median = walls[Math.floor(walls.length / 2)];
const avg = walls.reduce((a, b) => a + b, 0) / walls.length;
console.log(
	JSON.stringify({
		summary: labelPrefix,
		n: walls.length,
		min_ms: Math.round(walls[0]),
		median_ms: Math.round(median),
		avg_ms: Math.round(avg),
		max_ms: Math.round(walls[walls.length - 1]),
		walls_ms: walls.map((x) => Math.round(x)),
	}),
);
