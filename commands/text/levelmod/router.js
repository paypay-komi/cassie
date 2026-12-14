const { buildMessage } = require("../../../lib/v2Reply");
const { PINK, ERROR } = require("../../../lib/levelmod/theme");

const HELP = "## 🐰 Levelmod burrow\nPrefix `c.levelmod <hop>` · alias `c.burrowxp`\n\n**Hops**\nreactionxp, curve, maxlevel, xpsource, wordxp, effort, voteboost, voicescale, xptoggle, boostmode\nweekboard, monthboard, reactboard, voiceboard, highlight, vanity, firstplace, leavereset\nsetlevel, setprogress, resetxp, xplock, lvltags, lvlimage, lvlembed, lvltest\n\n**Mod paws**\nforceban, unwarn, clearwarns, caseedit, mutelist, punishlist, caseproof, purgefilter\nbandefault, mutedefault, hopmute, modlogstyle, togglensfw\n\n**Roles**\ngiverole, takerole, rolemake, rolecolor, massrole, nickset, modroles, dashroles, rrtype, colorpalette\n\n**Messages**\nmsgbuild, msgedit, bunnysay";

module.exports = {
	commandId: "090c0097-719a-4e19-aed5-ff5fa1b231f9",
	name: "levelmod",
	aliases: ["burrowxp"],
	slash: false,
	description: "Extra hops, mod paws, colour roles, and message tools.",
	dmUse: false,
	category: {
		name: "Social",
		emoji: "🐰",
		description: "Community features and interactions.",
		order: 61,
	},
	async execute(message, args) {
		if (args.length) {
			return message.reply(buildMessage("🐰 I don't know the hop `" + args[0] + "`. Try `c.levelmod` for the burrow map.", ERROR));
		}
		return message.reply(buildMessage(HELP, PINK));
	},
};
