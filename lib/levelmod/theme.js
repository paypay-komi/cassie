// Accent colors for levelmod replies. Cassie already uses
// accent colors on components-v2 containers; these stay local to new features.
const PINK = 0xf4a7c3;
const CARROT = 0xf5a142;
const ERROR = 0xe05252;

const copy = {
	noGuild: "This command only works in a server.",
	denied: "You don't have permission to do that. Ask a server manager for the right role.",
	ownerLock: "The server owner locked XP changes. Only they can change that.",
	saved: "Saved.",
	missing: "I couldn't find that. Check the name and try again.",
};

function bunny(text) {
	return text;
}

module.exports = { PINK, CARROT, ERROR, copy, bunny };
