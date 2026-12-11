// Maps raw command-stat names to the public-facing feature names used on the
// landing page. Utility/owner-only commands are intentionally ignored so the
// "most popular feature" reflects actual features rather than bot upkeep.
const GAME_NAMES = new Set([
	"slots",
	"blackjack",
	"coinflip",
	"8ball",
	"roll",
	"flip",
	"minesweeper",
	"snake",
	"sudoku",
	"wordsearch",
	"mastermind",
	"maze",
]);

const EXCLUDED_NAMES = new Set([
	"say",
	"eval",
	"botowner",
	"servercopy",
	"restarttailscale",
	"emojicopy",
	"dashboard",
	"website",
	"help",
	"ping",
	"botstats",
	"stats",
	"activity",
	"userinfo",
	"mydata",
	"prefix",
]);

const EXCLUDED_PREFIXES = ["reload.", "prefix."];

const FEATURE_RULES = [
	["Reaction GIFs", (name) => name.startsWith("action.")],
	["Games", (name) => isGameCommand(name)],
	["AI Chat", (name) => ["chat", "ai", "badadvice", "nsfw"].includes(name)],
	["Idea Wall", (name) => name.startsWith("idea.")],
	["Reminders", (name) => name.startsWith("reminders.")],
	["AFK", (name) => name.startsWith("afk.")],
	["Tags", (name) => name === "tag" || name.startsWith("tag.")],
	[
		"Economy",
		(name) =>
			[
				"daily",
				"work",
				"pay",
				"balance",
				"transactions",
				"leaderboard",
				"economy",
				"economy.config",
				"economy.balance",
			].includes(name),
	],
	["Moderation", (name) => name.startsWith("mod.") || ["ban", "unban"].includes(name)],
	["Automod", (name) => name.startsWith("automod.")],
	["Alt Guard", (name) => name.startsWith("alt.")],
	["Tickets", (name) => name.startsWith("tickets.")],
	["Starboard", (name) => name.startsWith("starboard.")],
	["Levels", (name) => name.startsWith("levels.")],
	["Voicemaster", (name) => name.startsWith("vm.")],
	["Invite Tracker", (name) => name.startsWith("invites.") || name === "invitestats"],
	["Boost Messages", (name) => name.startsWith("boost.")],
	["Counting", (name) => name.startsWith("counting.")],
	["Todo", (name) => name.startsWith("todo.")],
	["Time Capsules", (name) => name.startsWith("timecapsule.")],
	["Timezones", (name) => name.startsWith("time.")],
	["Autoroles", (name) => name.startsWith("autorole.")],
	["Animals", (name) => name.startsWith("animal.")],
	["Voting", (name) => name.startsWith("vote.") || name === "claimvotestreak"],
	["Marriage", (name) => ["marry", "divorce", "spouses"].includes(name)],
	["UwU", (name) => name === "uwu"],
	["Brainfuck", (name) => name === "bf"],
	["Court", (name) => name.startsWith("court.")],
	["Honeypot", (name) => name.startsWith("honeypot.")],
	["Echo Chamber", (name) => name.startsWith("echochamber.")],
	["Announcements", (name) => ["subscribe", "unsubscribe"].includes(name)],
	["Meow Mode", (name) => name === "meow"],
];

function isGameCommand(name) {
	if (!name) return false;
	return name.startsWith("games.") || GAME_NAMES.has(name);
}

function featureForCommand(name) {
	if (!name) return null;
	if (EXCLUDED_NAMES.has(name)) return null;
	if (EXCLUDED_PREFIXES.some((prefix) => name.startsWith(prefix))) return null;

	for (const [feature, matches] of FEATURE_RULES) {
		if (matches(name)) return feature;
	}
	return "Other";
}

function summarizeFeatures(rows) {
	const totals = new Map();
	for (const row of rows || []) {
		const feature = featureForCommand(row.commandName);
		if (!feature) continue;
		totals.set(feature, (totals.get(feature) || 0) + Number(row.count || 0));
	}
	return [...totals.entries()]
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count);
}

module.exports = { isGameCommand, featureForCommand, summarizeFeatures };
