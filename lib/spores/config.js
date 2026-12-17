/**
 * Spore settings. Everything has a working default; to change something, add a
 * "spores" block to the (gitignored) config.json, e.g.
 *
 *   "spores": { "xfix": { "host": "fxtwitter.com" }, "echo": { "ttlSeconds": 120 } }
 *
 * No channel IDs live in code: media channels are chosen per server with
 * `c.spores xfix` (or the panel's "toggle x-fix here" button).
 */
const DEFAULTS = {
	xfix: { enabled: true, host: "fixupx.com", channels: [], allowEverywhere: false },
	echo: {
		enabled: true,
		ttlSeconds: 180,
		cooldownSeconds: 5,
		channels: [],
		// trigger = unicode emoji, custom emote name, or custom emote id
		actions: {
			hug: ["🫂", "🤗", "buno_hamster_hug", "buno_holdheart"],
			pat: ["buno_pat"],
		},
	},
	panel: { randomPrefix: "buno_", randomEmotes: [], hugEmote: "🫂" },
};

function loadConfig() {
	let user = {};
	try {
		user = require("../../config.json").spores || {};
	} catch {
		// no config.json (or no spores block): defaults are fine
	}
	const out = {};
	for (const k of Object.keys(DEFAULTS)) out[k] = { ...DEFAULTS[k], ...(user[k] || {}) };
	return out;
}

module.exports = { DEFAULTS, loadConfig };
