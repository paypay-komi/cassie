const { clampText } = require("./publicText");

const FORTUNES = [
	"A quiet afternoon will treat you kindly.",
	"Share a snack. It comes back as a better conversation.",
	"The next small task you finish will feel bigger than it is.",
	"Someone is glad you showed up today.",
	"Leave one kind message where you usually only read.",
	"A walk around the block beats one more refresh.",
	"Your patience is about to save you a mess.",
	"Try the thing you keep calling 'later'. Later can be short.",
	"A friend would like the voice note more than the perfect paragraph.",
	"Water the plant. Then drink some yourself.",
	"The silly idea is the one worth saying out loud.",
	"You will find something you lost in the second place you look.",
	"Rest counts. You do not have to earn the evening.",
	"Send the thank-you before the moment cools off.",
	"A warm drink and a finished sentence. That is enough.",
	"Good news is already walking over. Give it a minute.",
];

const CAT_FACTS = [
	"Cats sleep about twice as long as people do, often in short bursts.",
	"A cat's purr sits at a low frequency that they also use when they are hurting, not only when they are happy.",
	"Most cats land on their feet because they twist the front and back of the body in opposite directions.",
	"A house cat can see well in dim light, but it still cannot see in total darkness.",
	"Whiskers are roughly as wide as the body, so a cat can judge a gap before walking through it.",
	"Cats have a tiny extra organ in the roof of the mouth for reading smells.",
	"Kneading is a leftover from kittenhood, when it helped milk flow.",
	"A slow blink at a cat is a friendly signal. Many cats blink back.",
	"The nose print of a cat is as individual as a fingerprint.",
	"Cats sweat through their paw pads, which is why excited paws can feel damp.",
	"Adult cats usually meow at people more than they meow at other cats.",
	"A cat's ears can point in different directions at the same time.",
	"Grass is a common snack for cats. It can help them bring up hairballs.",
	"The oldest known domestic-cat companionship goes back thousands of years, not just a few centuries.",
	"A raised tail with a curled tip is often a greeting.",
	"Cats dream. Their paws and whiskers twitch in the same way sleeping dogs do.",
];

const DOG_FACTS = [
	"A dog's nose print is unique, the way a person's fingerprint is.",
	"Dogs hear higher pitches than people, which is why a quiet whistle still works.",
	"The wag is not one signal. A loose wag and a stiff wag mean different things.",
	"Puppies are born unable to see or hear. Those senses come in over the first weeks.",
	"Dogs pant to cool down because they barely sweat through their skin.",
	"A dog can learn the names of dozens of toys if you practice the names one at a time.",
	"Yawning can be a calming signal, not only a sign of being tired.",
	"Dogs dream. You can see it in small twitches and quiet barks during sleep.",
	"The wet nose helps catch scents. Dry noses happen too, and are not always a problem.",
	"Most dogs have about 18 muscles controlling each ear.",
	"A dog turned sideways in a doorway is often asking for a scratch, not blocking you.",
	"Short daily walks do more for most dogs than one huge weekend outing.",
	"Dogs read human faces well enough to notice when a familiar person looks upset.",
	"Chewing is normal stress relief. A safe chew beats a shoe.",
	"Some dogs prefer to lean their weight on you. That is a common way to stay close.",
	"Tail docking and ear cropping are cosmetic. A dog communicates better with both left natural.",
];

function pickOne(list, random = Math.random) {
	if (!list.length) return "";
	const index = Math.floor(random() * list.length);
	return list[Math.max(0, Math.min(list.length - 1, index))];
}

function parseChoices(text) {
	const raw = String(text || "");
	const parts = (raw.includes("|") ? raw.split("|") : raw.split(","))
		.map((s) => clampText(s, 80))
		.filter(Boolean);
	if (parts.length < 2 || parts.length > 20) return null;
	return parts;
}

function choose(options, random = Math.random) {
	return options[Math.floor(random() * options.length)];
}

function shipScore(a, b) {
	const key = [String(a || "").toLowerCase(), String(b || "").toLowerCase()].sort().join("|");
	let hash = 0;
	for (const ch of key) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
	return hash % 101;
}

function shipName(a, b) {
	const left = String(a || "").replace(/[^\p{L}\p{N}]/gu, "");
	const right = String(b || "").replace(/[^\p{L}\p{N}]/gu, "");
	const aCut = left.slice(0, Math.max(1, Math.ceil(left.length / 2)));
	const bCut = right.slice(Math.floor(right.length / 2));
	return (aCut + bCut) || "pair";
}

function shipLine(score) {
	if (score >= 90) return "Ridiculously fond of each other.";
	if (score >= 70) return "This would be a sweet story.";
	if (score >= 40) return "Friendly, with room to grow.";
	if (score >= 15) return "Polite acquaintances. Cake might help.";
	return "Better as teammates than as a couple.";
}

module.exports = {
	FORTUNES,
	CAT_FACTS,
	DOG_FACTS,
	pickOne,
	parseChoices,
	choose,
	shipScore,
	shipName,
	shipLine,
};
