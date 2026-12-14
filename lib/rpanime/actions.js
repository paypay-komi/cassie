const { levenshtein } = require("../didyoumean");
const { fetchJson } = require("./http");
const { safeImageUrl } = require("./text");

/**
 * Roleplay hops that Cassie did not already have as their own action.
 * Closest older hops (wave, bless, slam, and so on) stay where they are.
 * Seasonal hops follow UTC so tests and servers agree on the window.
 */
const ACTIONS = {
	bye: {
		group: "interact",
		needsTarget: true,
		gif: "wave",
		text: (author, target) => `${author} hops a little goodbye at ${target}, ears flopping. 🐰`,
	},
	heal: {
		group: "interact",
		needsTarget: true,
		text: (author, target) => `${author} nudges a carrot toward ${target}. Feel better soon. 🥕`,
	},
	smack: {
		group: "interact",
		needsTarget: true,
		gif: "slap",
		count: "smack",
		text: (author, target) => `${author} bops ${target} with a soft paw. Thump!`,
	},
	splash: {
		group: "interact",
		needsTarget: true,
		text: (author, target) => `${author} splashes burrow-puddle water at ${target}.`,
	},
	spray: {
		group: "interact",
		needsTarget: true,
		text: (author, target) => `${author} spritzes ${target} with a tiny bottle. Ears twitch.`,
	},
	banghead: {
		group: "act",
		gif: null,
		text: (author, target) => line(author, target, "bonks their own fluffy head. Thump thump."),
	},
	fly: {
		group: "act",
		text: (author, target) => line(author, target, "binkies so high they almost leave the burrow."),
	},
	like: {
		group: "act",
		gif: "smile",
		text: (author, target) => (
			target
				? `${author} likes ${target}, nose twitching happily. 🐰`
				: `${author} does a happy nose-twitch. They like this.`
		),
	},
	play: {
		group: "act",
		gif: "dance",
		text: (author, target) => line(author, target, "drops into a play-bow and hops in a circle."),
	},
	pout: {
		group: "act",
		gif: "pout",
		text: (author, target) => line(author, target, "pouts, ears flat against their head."),
	},
	sing: {
		group: "act",
		text: (author, target) => line(author, target, "sings a little burrow song. 🐇"),
	},
	smug: {
		group: "act",
		gif: "smug",
		text: (author, target) => line(author, target, "looks smug, one ear cocked."),
	},
	think: {
		group: "act",
		gif: "think",
		text: (author, target) => line(author, target, "thinks, one paw on their chin."),
	},
	vomit: {
		group: "act",
		text: (author, target) => line(author, target, "has a sad tummy hop and gives the snack back."),
	},
	wag: {
		group: "act",
		text: (author, target) => line(author, target, "wiggles their fluffy tail."),
	},
	baka: {
		group: "react",
		needsTarget: true,
		gif: "baka",
		text: (author, target) => `${author} calls ${target} a silly bun. Baka!`,
	},
	bored: {
		group: "react",
		gif: "bored",
		text: (author, target) => line(author, target, "flops onto their side. The burrow is too quiet."),
	},
	confused: {
		group: "react",
		text: (author, target) => line(author, target, "tilts both ears. Huh?"),
	},
	disgust: {
		group: "react",
		text: (author, target) => line(author, target, "wrinkles their nose and thumps once. No thank you."),
	},
	drunk: {
		group: "react",
		text: (author, target) => line(author, target, "wobbles through a silly binky, like they nibbled too many fizzy berries."),
	},
	fail: {
		group: "react",
		gif: "facepalm",
		text: (author, target) => line(author, target, "faceplants into a pile of hay. The hop did not hop."),
	},
	nope: {
		group: "react",
		gif: "nope",
		text: (author, target) => line(author, target, "thumps no. Nope!"),
	},
	psycho: {
		group: "react",
		text: (author, target) => line(author, target, "gets a wild sparkle in their eyes and binkies in a very intense circle. Still a bunny."),
	},
	teehee: {
		group: "react",
		gif: "laugh",
		text: (author, target) => line(author, target, "giggles into their paws. Teehee."),
	},
	thinking: {
		group: "react",
		gif: "think",
		text: (author, target) => line(author, target, "is still thinking. One ear swivels, then the other."),
	},
	wasted: {
		group: "react",
		gif: "sleep",
		text: (author, target) => line(author, target, "flops over, all hopped out."),
	},
	tsundere: {
		group: "type",
		text: (author, target) => (
			target
				? `${author} huffs at ${target}. It is not like I saved you a carrot or anything.`
				: `${author} huffs. It is not like I saved you a carrot or anything.`
		),
	},
	deredere: {
		group: "type",
		text: (author, target) => (
			target
				? `${author} beams at ${target}, all sweet hops and happy ears. 🐰`
				: `${author} beams, all sweet hops and happy ears. 🐰`
		),
	},
	yandere: {
		group: "type",
		text: (author, target) => (
			target
				? `${author} smiles softly at ${target} and decides they are the favorite bun. They hop a little closer.`
				: `${author} smiles softly and decides you are their favorite bun. They hop a little closer.`
		),
	},
	throw: {
		group: "season",
		season: "christmas",
		text: (author, target) => (
			target
				? `${author} lobs a snowball at ${target} with a fluffy paw.`
				: `${author} lobs a snowball with a fluffy paw.`
		),
	},
	trick: {
		group: "season",
		season: "halloween",
		text: (author, target) => (
			target
				? `${author} holds a pawful of treats out to ${target}. Trick or treat? 🥕`
				: `${author} holds out a pawful of treats. Trick or treat? 🥕`
		),
	},
};

const GROUP_LABELS = [
	["interact", "Interact"],
	["act", "Act"],
	["react", "React"],
	["type", "Character"],
	["season", "Season"],
];

function line(author, target, body) {
	if (!target) return `${author} ${body}`;
	return `${author} ${body.replace(/\.$/, "")} toward ${target}.`;
}

/**
 * Christmas snowballs: December 1 through January 6, UTC.
 * Halloween treats: all of October, UTC.
 */
function seasonOpen(season, now) {
	const when = now instanceof Date ? now : new Date(now);
	const month = when.getUTCMonth();
	const day = when.getUTCDate();
	if (season === "christmas") return month === 11 || (month === 0 && day <= 6);
	if (season === "halloween") return month === 9;
	return true;
}

function seasonText(name) {
	if (name === "throw") {
		return "Snowballs are a December burrow tradition, through January 6 (UTC). The pile is bare today. 🐰";
	}
	return "Trick-or-treat hops only happen in October (UTC). The treat paw is empty today. 🥕";
}

function helpText() {
	const lines = [
		"## Burrow hops",
		"Say `c.roleplay <hop>` and mention a friend when the hop needs one.",
		"",
	];
	for (const [group, label] of GROUP_LABELS) {
		const names = Object.entries(ACTIONS)
			.filter(([, spec]) => spec.group === group)
			.map(([name]) => name);
		lines.push(`**${label}:** ${names.join(", ")}`);
	}
	lines.push("**Tally:** counts");
	lines.push("-# Snowballs hop in December. Treats hop in October. 🐰🥕");
	return lines.join("\n");
}

function suggestAction(input) {
	let best = null;
	let bestDist = 3;
	for (const name of Object.keys(ACTIONS)) {
		const dist = levenshtein(String(input || "").toLowerCase(), name);
		if (dist < bestDist) {
			best = name;
			bestDist = dist;
		}
	}
	return best;
}

function unknownText(name) {
	const guess = suggestAction(name);
	const hint = guess ? ` Did you mean \`${guess}\`?` : "";
	return `That hop isn't in the burrow book.${hint} Try \`c.roleplay\` for the list. 🐰`;
}

function planAction({ name, authorLabel, targetLabel = "", now = new Date(), blocked = false }) {
	const key = String(name || "").toLowerCase();
	if (!key || key === "help") return { ok: true, kind: "help", text: helpText() };
	if (key === "counts" || key === "tally") return { ok: true, kind: "counts" };
	const spec = ACTIONS[key];
	if (!spec) return { ok: false, kind: "unknown", text: unknownText(key) };
	if (spec.season && !seasonOpen(spec.season, now)) {
		return { ok: false, kind: "season", text: seasonText(key) };
	}
	if (spec.needsTarget && !targetLabel) {
		return {
			ok: false,
			kind: "target",
			text: `Mention someone so this hop has a friend. Example: \`c.roleplay ${key} @friend\`. 🐰`,
		};
	}
	if (blocked && targetLabel) {
		return {
			ok: false,
			kind: "blocked",
			text: "Action hops are off between you two. Either of you can open the path with `unblock`.",
		};
	}
	return {
		ok: true,
		kind: "action",
		action: key,
		gif: spec.gif || null,
		count: spec.count || null,
		text: spec.text(authorLabel, targetLabel),
	};
}

/** Optional SFW gif. The hop still ships as text when this fails. */
async function fetchActionGif(category, fetchImpl) {
	if (!category) return null;
	try {
		const body = await fetchJson(`https://nekos.best/api/v2/${encodeURIComponent(category)}`, { fetchImpl });
		return safeImageUrl(body?.results?.[0]?.url);
	} catch {
		return null;
	}
}

module.exports = {
	ACTIONS,
	seasonOpen,
	helpText,
	planAction,
	fetchActionGif,
	suggestAction,
};
