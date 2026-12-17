// Accent for serverops replies. Reuses Cassie's rank-card pink.
const { DEFAULT_ACCENT } = require("../rankCard");

// Rare harmless easter egg. No permission checks, no mentions.
const KOMI_CARROT = [
	"🐰 (\\(\\",
	"   (-.-)  a quiet carrot for Komi",
	'   o_(")(")',
].join("\n");

function komiCarrot(random = Math.random) {
	const roll = typeof random === "function" ? random() : Number(random);
	if (!Number.isFinite(roll) || roll >= 1 / 48) return "";
	return KOMI_CARROT;
}

module.exports = { DEFAULT_ACCENT, KOMI_CARROT, komiCarrot };
