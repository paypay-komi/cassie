// Bunny pink and carrot orange for levelmod replies. Cassie already uses
// accent colors on components-v2 containers; these stay local to new features.
const PINK = 0xf4a7c3;
const CARROT = 0xf5a142;
const ERROR = 0xe05252;

const copy = {
	noGuild: "🐰 This hop only works inside a burrow (a server).",
	denied: "🥕 Your paws can't do that. A burrow keeper needs to hand you the right role.",
	ownerLock: "🐰 The burrow owner locked XP changes. Only they can thump this.",
	saved: "🥕 Tucked that into the burrow.",
	missing: "🐰 I couldn't find that. Check the name and try the hop again.",
};

function bunny(text) {
	return text;
}

module.exports = { PINK, CARROT, ERROR, copy, bunny };
