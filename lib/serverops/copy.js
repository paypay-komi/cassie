// Bunny voice for serverops replies. Reuses Cassie's rank-card pink.
const { DEFAULT_ACCENT } = require("../rankCard");

// Komi's Discord id is not labeled anywhere in config, so this stays a rare
// roll for everyone. It never checks permissions and never mentions anyone.
const KOMI_CARROT = [
	"🐰 (\\(\\",
	"   (-.-)  a quiet carrot for Komi, who keeps Cassie's burrow standing",
	'   o_(")(")',
].join("\n");

function komiCarrot(random = Math.random) {
	const roll = typeof random === "function" ? random() : Number(random);
	if (!Number.isFinite(roll) || roll >= 1 / 48) return "";
	return KOMI_CARROT;
}

module.exports = { DEFAULT_ACCENT, KOMI_CARROT, komiCarrot };
