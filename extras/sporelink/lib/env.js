"use strict";
/**
 * Load key=value pairs from a single env file into process.env
 * (does not overwrite keys that are already set). Never logs values.
 */
const fs = require("fs");
const path = require("path");

// Local .env only. Never point this at a shared creds directory.
const ENV_PATH = process.env.SPORELINK_ENV_FILE || path.join(__dirname, "..", ".env");

function loadEnv(filePath = ENV_PATH) {
	let raw;
	try {
		raw = fs.readFileSync(filePath, "utf8");
	} catch (err) {
		if (err && err.code === "ENOENT") return false;
		throw err;
	}
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq <= 0) continue;
		const key = trimmed.slice(0, eq).trim();
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
		let val = trimmed.slice(eq + 1).trim();
		if (
			(val.startsWith('"') && val.endsWith('"')) ||
			(val.startsWith("'") && val.endsWith("'"))
		) {
			val = val.slice(1, -1);
		}
		if (process.env[key] === undefined) process.env[key] = val;
	}
	return true;
}

module.exports = { loadEnv, ENV_PATH };
