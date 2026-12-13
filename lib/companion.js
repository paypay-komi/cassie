const SPECIES = {
	bunny: { emoji: "🐰", label: "bunny" },
	cat: { emoji: "🐱", label: "cat" },
	fox: { emoji: "🦊", label: "fox" },
	owl: { emoji: "🦉", label: "owl" },
	otter: { emoji: "🦦", label: "otter" },
	frog: { emoji: "🐸", label: "frog" },
};

const ADOPT_COST = 200;
const FEED_COST = 25;
const RENAME_COST = 50;
const FEED_COOLDOWN_MS = 30 * 60 * 1000;
const PLAY_COOLDOWN_MS = 20 * 60 * 1000;
const HUNGER_PER_HOUR = 4;
const HAPPY_PER_HOUR = 2;

function clamp(n) {
	return Math.max(0, Math.min(100, Math.round(n)));
}

function applyDecay(pet, now = Date.now()) {
	const tended = new Date(pet.tendedAt || pet.adoptedAt || now).getTime();
	const hours = Math.max(0, (now - tended) / 3_600_000);
	return {
		...pet,
		hunger: clamp((pet.hunger ?? 80) - hours * HUNGER_PER_HOUR),
		happiness: clamp((pet.happiness ?? 80) - hours * HAPPY_PER_HOUR),
	};
}

function meter(value) {
	const filled = Math.round((clamp(value) / 100) * 8);
	return "█".repeat(filled) + "░".repeat(8 - filled);
}

function cooldownReady(lastAt, now, cooldownMs) {
	if (!lastAt) return { ok: true };
	const next = new Date(lastAt).getTime() + cooldownMs;
	if (now >= next) return { ok: true };
	return { ok: false, next: new Date(next) };
}

function renderStatus(pet, now = Date.now()) {
	const live = applyDecay(pet, now);
	const species = SPECIES[live.species] || { emoji: "🐾", label: live.species };
	return [
		`## ${species.emoji} ${live.name}`,
		`A ${species.label}.`,
		`Hunger ${meter(live.hunger)} ${live.hunger}`,
		`Happiness ${meter(live.happiness)} ${live.happiness}`,
	].join("\n");
}

function cleanPetName(raw) {
	const name = String(raw || "").trim().replace(/\s+/g, " ").slice(0, 24);
	if (!/^[\p{L}\p{N}][\p{L}\p{N} '-]{0,23}$/u.test(name)) return null;
	return name;
}

module.exports = {
	SPECIES,
	ADOPT_COST,
	FEED_COST,
	RENAME_COST,
	FEED_COOLDOWN_MS,
	PLAY_COOLDOWN_MS,
	applyDecay,
	meter,
	cooldownReady,
	renderStatus,
	cleanPetName,
	clamp,
};
