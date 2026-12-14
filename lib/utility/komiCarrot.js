"use strict";

// A tiny thank-you for Komi (nekomi1_), who looks after Cassie.
// There is no labeled id in config, so this stays a rare random hop (about 1 in 40).
// It never grants permissions, never pings, and never changes what the command does.

const ART = ["(\\\\(", "( -.-)  a carrot, for Komi", 'o_(")(")'].join("\n");

function labeledKomiId() {
	try {
		const config = require("../../config.json");
		const id = config && config.komiId;
		if (id && /^\d{15,22}$/.test(String(id))) return String(id);
	} catch {
		// config.json is gitignored and often absent here.
	}
	return null;
}

function shouldShowKomiCarrot(userId, rng = Math.random) {
	const id = labeledKomiId();
	if (id) return String(userId || "") === id;
	return rng() < 1 / 40;
}

function withKomiCarrot(text, userId, rng = Math.random) {
	if (!shouldShowKomiCarrot(userId, rng)) return text;
	const hidden = ART.split("\n").map((line) => `-# ${line}`).join("\n");
	return `${text}\n${hidden}`;
}

module.exports = { ART, labeledKomiId, shouldShowKomiCarrot, withKomiCarrot };
