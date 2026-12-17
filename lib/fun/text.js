const { hashString } = require("./rng");

const FORTUNES = [
	"A quiet burrow and a loud laugh are both on your path.",
	"Share the carrot. The second bite tastes better.",
	"Someone nearby is one hop away from being a friend.",
	"Rest your ears. The good news arrives after a nap.",
	"A small thump today keeps a bigger worry out of the serverstash.",
	"Follow the clover, not the shortcut that smells like trouble.",
	"You will find something you lost inside a pocket of patience.",
	"A binky is allowed, even on an ordinary Monday.",
	"The next paw you high-five has been hoping you would.",
	"Leave a little lettuce for tomorrow. Tomorrow is hungry too.",
];

const CAT_FACTS = [
	"Cats spend about a third of their lives grooming, which is a lot of tongue work.",
	"A group of cats is called a clowder.",
	"Cats can make over a hundred different sounds. Dogs stop around ten.",
	"A cat's nose print is unique, like a tiny paw-stamp of identity.",
	"Adult cats mostly meow at people, not at other cats.",
	"The hearing of a cat reaches higher than a dog's, and much higher than ours.",
	"Cats sleep 12 to 16 hours a day. A burrow nap would be proud.",
	"Whiskers are roughly as wide as the cat's body, a built-in gap checker.",
];

const DOG_FACTS = [
	"A dog's nose print is unique, the same way a fingerprint is.",
	"Dogs can learn more than a hundred words when the training is kind and consistent.",
	"The soft flap of a dog's ear is called a leather.",
	"Puppies are born blind and deaf, and find their family by warmth and smell.",
	"A dog's sense of smell is thousands of times sharper than a human's.",
	"Tail wags are a language: height and speed both change the meaning.",
	"Dogs sweat a little through their paws and cool off mostly by panting.",
	"The oldest known dog breed traces back several thousand years.",
];

const SHIP_LINES = [
	[90, "carrot soulmates. The burrow already set a place for two."],
	[75, "a strong hop. Ears up, paws in."],
	[55, "burrow friends with a shy little binky."],
	[35, "an awkward sniff. Give it a carrot and some time."],
	[0, "two bunnies passing in the meadow. Polite, not paired."],
];

function plain(value, max = 80) {
	return String(value || "")
		.replace(/[`*_~|<>]/g, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, max);
}

function parseChoices(input) {
	const raw = String(input || "").trim();
	if (!raw) return [];
	const piped = raw
		.split("|")
		.map((part) => plain(part))
		.filter(Boolean);
	if (piped.length >= 2) return piped;
	const ored = raw
		.split(/\s+or\s+/i)
		.map((part) => plain(part))
		.filter(Boolean);
	if (ored.length >= 2) return ored;
	return piped;
}

function choose(options, rng = Math.random) {
	if (!options || options.length < 2) return null;
	const index = Math.floor(rng() * options.length);
	return options[Math.min(options.length - 1, Math.max(0, index))];
}

function shipScore(left, right) {
	const key = [plain(left, 40).toLowerCase(), plain(right, 40).toLowerCase()]
		.sort()
		.join("|");
	return hashString(key) % 101;
}

function shipVerdict(score) {
	const row = SHIP_LINES.find((entry) => score >= entry[0]) || SHIP_LINES.at(-1);
	return row[1];
}

function fortune(rng = Math.random) {
	return FORTUNES[Math.floor(rng() * FORTUNES.length)];
}

function bananaCm(userId) {
	// Same bunny, same banana. The measure is a joke, not a new roll every hop.
	return 3 + (hashString(`banana:${userId}`) % 28);
}

function bananaLine(cm) {
	if (cm < 8) return "a shy little sprout, about one floppy ear tip.";
	if (cm < 16) return "a respectable snack, roughly one carrot and a nibble.";
	if (cm < 24) return "a proud banana. The burrow would notice.";
	return "legendary produce. Please do not trip on it.";
}

function spongify(text) {
	let upper = false;
	let out = "";
	for (const char of String(text || "")) {
		if (!/[a-z]/i.test(char)) {
			out += char;
			continue;
		}
		out += upper ? char.toUpperCase() : char.toLowerCase();
		upper = !upper;
	}
	return out;
}

function pickFact(list, rng = Math.random) {
	if (!list?.length) return null;
	return list[Math.floor(rng() * list.length) % list.length];
}

const SMASH_LINES = {
	smash: "Smash. This bunny would share a carrot and a sunny patch.",
	pass: "Pass. This bunny gives a polite ear-flick and hops along.",
};

function smashPass(rng = Math.random) {
	const verdict = rng() < 0.5 ? "smash" : "pass";
	return { verdict, line: SMASH_LINES[verdict] };
}

// About 1 in 40 fortune cookies. No ping, no powers — just a thank-you.
const KOMI_NOTE = [
	"A rare clover turned up in the cookie: thank you, Komi, for building Cassie and keeping her burrow kind.",
	"(\\_/)",
	"(•ᴗ•)",
	'(")_(")',
].join("\n");

function rareKomiNote(rng = Math.random) {
	if (rng() < 1 / 40) return KOMI_NOTE;
	return null;
}

function castSmashVote(previous, choice, tally = {}) {
	if (choice !== "smash" && choice !== "pass") {
		return { error: "choice", message: "Vote smash or pass." };
	}
	const next = { smash: tally.smash || 0, pass: tally.pass || 0 };
	if (previous === choice) {
		return { error: "repeat", tally: next, message: "You already voted that way." };
	}
	if (previous === "smash") next.smash = Math.max(0, next.smash - 1);
	if (previous === "pass") next.pass = Math.max(0, next.pass - 1);
	next[choice] += 1;
	return {
		tally: next,
		choice,
		message: `Vote tucked in. Smash **${next.smash}** · pass **${next.pass}**.`,
	};
}

module.exports = {
	FORTUNES,
	CAT_FACTS,
	DOG_FACTS,
	plain,
	parseChoices,
	choose,
	shipScore,
	shipVerdict,
	fortune,
	bananaCm,
	bananaLine,
	spongify,
	pickFact,
	smashPass,
	KOMI_NOTE,
	rareKomiNote,
	castSmashVote,
};
