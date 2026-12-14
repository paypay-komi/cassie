/**
 * A rare spare carrot for Komi.
 * His user id is not in this repo's config, so this is a random drawing,
 * not a permission check. It never pings and never changes what a command can do.
 */
const CARROT_ODDS = 1 / 40;

function komiCarrot(random = Math.random) {
	if (random() >= CARROT_ODDS) return "";
	return [
		"",
		"```",
		"(\\_/)",
		"(•.•)  a spare carrot, for Komi",
		"(\")(\")",
		"```",
		"-# Thanks for building Cassie.",
	].join("\n");
}

function withCarrot(text, random = Math.random) {
	const extra = komiCarrot(random);
	if (!extra) return text;
	return `${text}\n${extra}`;
}

module.exports = { CARROT_ODDS, komiCarrot, withCarrot };
