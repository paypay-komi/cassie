const { buildMessage } = require("../../../lib/v2Reply");
const { PINK, ERROR } = require("../../../lib/levelmod/theme");

const HELP = "## Level tools\nPrefix `c.levelmod <subcommand>` · alias `c.xptools`\n\n**XP**\nreactionxp, curve, maxlevel, xpsource, wordxp, effort, voteboost, voicescale, xptoggle, boostmode\nweekboard, monthboard, reactboard, voiceboard, highlight, vanity, firstplace, leavereset\nsetlevel, setprogress, resetxp, xplock, lvltags, lvlimage, lvlembed, lvltest\n\n**Mod**\nforceban, unwarn, clearwarns, caseedit, mutelist, punishlist, caseproof, purgefilter\nbandefault, mutedefault, softmute, modlogstyle, togglensfw\n\n**Roles**\ngiverole, takerole, rolemake, rolecolor, massrole, nickset, modroles, dashroles, rrtype, colorpalette\n\n**Messages**\nmsgbuild, msgedit, saymsg";

module.exports = {
	commandId: "090c0097-719a-4e19-aed5-ff5fa1b231f9",
	name: "levelmod",
	aliases: ["xptools"],
	slash: false,
	description: "Extra leveling tools, mod helpers, colour roles, and message builders.",
	dmUse: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 61,
	},
	async execute(message, args) {
		if (args.length) {
			return message.reply(buildMessage("Unknown subcommand `" + args[0] + "`. Try `c.levelmod` for the list.", ERROR));
		}
		return message.reply(buildMessage(HELP, PINK));
	},
};
