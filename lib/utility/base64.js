"use strict";

function encodeBase64(text) {
	return Buffer.from(String(text), "utf8").toString("base64");
}

function decodeBase64(text) {
	const raw = String(text || "").trim();
	if (!raw || raw.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
		return { ok: false };
	}
	const buf = Buffer.from(raw, "base64");
	const again = buf.toString("base64").replace(/=+$/, "");
	if (again !== raw.replace(/=+$/, "")) return { ok: false };
	const out = buf.toString("utf8");
	if (out.includes("\uFFFD")) return { ok: false };
	return { ok: true, text: out };
}

module.exports = { encodeBase64, decodeBase64 };
