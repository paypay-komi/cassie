const sharp = require("sharp");
const { fetchImageBuffer } = require("../remoteImage");

const FACTS = {
	dog: [
		"A dog's nose print is unique.",
		"Dogs mostly cool off by panting, with a little sweat through their paws.",
		"Puppies are born unable to see or hear.",
		"Tail height changes what a wag means.",
	],
	dolphin: [
		"Dolphins sleep with one half of the brain awake.",
		"Each dolphin has a signature whistle, a little like a name.",
		"Dolphins live in groups called pods.",
		"They can recognize themselves in a mirror.",
	],
	duck: [
		"Duck quacks don't actually echo in the way the old myth claims they never do — they do, just quietly.",
		"A duck's feet don't freeze easily because the blood runs on a heat-saving loop.",
		"Ducks have a clear third eyelid for swimming.",
		"Baby ducks imprint on the first moving caregiver they follow.",
	],
	fox: [
		"A fox's hearing is sharp enough to catch a mouse under snow.",
		"Foxes use the earth's magnetic field when they pounce.",
		"A group of foxes is called a skulk.",
		"Fennec foxes dump heat through their huge ears.",
	],
	otter: [
		"Sea otters hold hands while they sleep so they don't drift apart.",
		"Otters have the densest fur of any mammal.",
		"They keep a favorite rock in a flap of skin for cracking shells.",
		"River otters can hold their breath for several minutes.",
	],
	panda: [
		"A newborn panda is about the size of a stick of butter.",
		"Pandas spend half the day eating bamboo.",
		"Their 'thumb' is a wrist bone adapted for gripping stalks.",
		"Panda cubs are born pink and almost furless.",
	],
	parrot: [
		"Parrots can outlive the humans who raise them.",
		"They grind food with a muscular stomach, not teeth.",
		"Many parrots are left-footed when they hold snacks.",
		"Their bright colors come from pigments and from the way feathers bend light.",
	],
	penguin: [
		"Emperor penguins can dive deeper than 500 meters.",
		"Penguins propose with a pebble.",
		"A group of penguins on land is a waddle. In the water, a raft.",
		"Their black-and-white suit hides them from above and below.",
	],
	raccoon: [
		"Raccoon hands are clever enough to open latches.",
		"Their black mask cuts glare, which helps night vision.",
		"Raccoons remember solutions to puzzles for years.",
		"They douse food in water, though the reason is still debated.",
	],
	snake: [
		"Snakes smell with their tongues.",
		"They shed their whole skin in one piece when they can.",
		"Some snakes give birth to live young instead of laying eggs.",
		"A snake's jaw can walk its meal in, one side at a time.",
	],
	turtle: [
		"A turtle's shell is part of its skeleton, ribs included.",
		"Some turtles breathe a little through their cloaca while hibernating.",
		"Sea turtles return to the region where they hatched.",
		"The shell has feeling. It isn't a suitcase.",
	],
};

const JSON_APIS = {
	dog: "https://dog.ceo/api/breeds/image/random",
	fox: "https://randomfox.ca/floof/",
	duck: "https://random-d.uk/api/v2/random",
	panda: "https://some-random-api.com/animal/panda",
	raccoon: "https://some-random-api.com/animal/raccoon",
};

function pickFact(species, rng = Math.random) {
	const list = FACTS[species] || [];
	if (!list.length) return "This one prefers naps to interviews.";
	return list[Math.floor(rng() * list.length)];
}

function commonsSearchUrl(term) {
	const url = new URL("https://commons.wikimedia.org/w/api.php");
	url.searchParams.set("action", "query");
	url.searchParams.set("format", "json");
	url.searchParams.set("generator", "search");
	url.searchParams.set("gsrsearch", `${term} animal`);
	url.searchParams.set("gsrlimit", "5");
	url.searchParams.set("gsrnamespace", "6");
	url.searchParams.set("prop", "pageimages");
	url.searchParams.set("piprop", "thumbnail");
	url.searchParams.set("pithumbsize", "640");
	return url.toString();
}

function photoUrlFromPayload(species, payload) {
	if (!payload || typeof payload !== "object") return null;
	if (species === "dog" && typeof payload.message === "string") return payload.message;
	if (species === "fox" && typeof payload.image === "string") return payload.image;
	if (species === "duck" && typeof payload.url === "string") return payload.url;
	if (typeof payload.image === "string") return payload.image;
	const pages = payload.query?.pages;
	if (pages && typeof pages === "object") {
		const page = Object.values(pages).find((entry) => entry?.thumbnail?.source);
		return page?.thumbnail?.source || null;
	}
	return null;
}

async function renderCard(species, fact) {
	const title = species[0].toUpperCase() + species.slice(1);
	const svg = `<svg width="640" height="400" xmlns="http://www.w3.org/2000/svg">
		<rect width="640" height="400" fill="#fff4e4"/>
		<circle cx="160" cy="170" r="90" fill="#f4c7a1"/>
		<ellipse cx="110" cy="90" rx="22" ry="48" fill="#f4c7a1"/>
		<ellipse cx="210" cy="90" rx="22" ry="48" fill="#f4c7a1"/>
		<circle cx="130" cy="160" r="8" fill="#3b2414"/>
		<circle cx="190" cy="160" r="8" fill="#3b2414"/>
		<text x="300" y="150" font-size="36" font-family="Inter, Noto Sans, sans-serif" fill="#3b2414">${title}</text>
		<text x="300" y="200" font-size="16" font-family="Inter, Noto Sans, sans-serif" fill="#6b4a32">paw-drawn, while the photo burrow naps</text>
	</svg>`;
	return sharp(Buffer.from(svg)).png().toBuffer();
}

async function fetchJson(url) {
	const response = await fetch(url, { headers: { "user-agent": "cassie-bunny-bot" } });
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return response.json();
}

async function loadAnimal(species, rng = Math.random) {
	const fact = pickFact(species, rng);
	try {
		const api = JSON_APIS[species] || commonsSearchUrl(species);
		const payload = await fetchJson(api);
		const photo = photoUrlFromPayload(species, payload);
		if (photo) {
			const raw = await fetchImageBuffer(photo);
			const buffer = await sharp(raw, { animated: false, failOn: "none" })
				.rotate()
				.resize({ width: 640, height: 640, fit: "inside" })
				.png()
				.toBuffer();
			return { buffer, fact, source: "photo" };
		}
	} catch {
		// A paw-drawn card still counts as the picture when the photo burrow is asleep.
	}
	return { buffer: await renderCard(species, fact), fact, source: "paw" };
}

module.exports = {
	FACTS,
	JSON_APIS,
	pickFact,
	commonsSearchUrl,
	photoUrlFromPayload,
	renderCard,
	loadAnimal,
};
