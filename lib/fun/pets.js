const HATCH_COST = 10;
const HATCH_COOLDOWN_MS = 60 * 60 * 1000;
const CARE_COOLDOWN_MS = 15 * 60 * 1000;
const TRAIN_COOLDOWN_MS = 20 * 60 * 1000;
const EXPLORE_MS = 10 * 60 * 1000;
const ADVENTURE_MS = 15 * 60 * 1000;
const POTION_COST = 20;
const STARTING_CARROTS = 20;

const RARITY_WEIGHTS = [
	["common", 50],
	["uncommon", 25],
	["rare", 15],
	["epic", 8],
	["legendary", 2],
];

const RARITY_RANK = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };

const SPECIES = {
	common: ["cottontail", "dustbun", "clover nibbler"],
	uncommon: ["lop", "meadow hare", "burrow scout"],
	rare: ["moon bun", "carrot sprite", "thump knight"],
	epic: ["star whisker", "storm hopper"],
	legendary: ["auric binky", "eclipse hare"],
};

const RARITY_CARROTS = { common: 4, uncommon: 6, rare: 8, epic: 12, legendary: 18 };
const RARITY_POWER = { common: 1, uncommon: 1.25, rare: 1.5, epic: 1.9, legendary: 2.4 };

const SICKNESSES = ["sniffles", "muddy paws", "wilted whiskers"];

function freshProfile() {
	return {
		carrots: STARTING_CARROTS,
		potions: 1,
		fish: 0,
		lastHatchAt: null,
		lastCareAt: null,
		lastTrainAt: null,
	};
}

function msUntil(then, now) {
	if (!then) return 0;
	return Math.max(0, new Date(then).getTime() - now);
}

function rollRarity(rng) {
	let roll = rng() * 100;
	for (const [name, weight] of RARITY_WEIGHTS) {
		roll -= weight;
		if (roll < 0) return name;
	}
	return "common";
}

function betterRarity(current, next) {
	return (RARITY_RANK[next] || 0) >= (RARITY_RANK[current] || 0) ? next : current;
}

function applyProgress(pet) {
	const level = 1 + Math.floor((pet.xp || 0) / 40);
	const stars = Math.min(5, Math.floor((level - 1) / 4));
	return { ...pet, level, stars };
}

function blankPet(species, rarity) {
	return applyProgress({
		species,
		rarity,
		nickname: null,
		xp: 0,
		hunger: 70,
		happiness: 80,
		health: 100,
		sick: false,
		sickness: null,
		busyUntil: null,
		busyKind: null,
	});
}

function hatch(profile, now, rng = Math.random) {
	const current = { ...freshProfile(), ...profile };
	if (current.carrots < HATCH_COST) {
		return { error: "poor", message: `An egg costs **${HATCH_COST}** carrots. You have **${current.carrots}**.` };
	}
	const wait = msUntil(current.lastHatchAt ? new Date(current.lastHatchAt).getTime() + HATCH_COOLDOWN_MS : 0, now);
	if (current.lastHatchAt && now - new Date(current.lastHatchAt).getTime() < HATCH_COOLDOWN_MS) {
		return { error: "cooldown", message: `The nest is still warm. Try again in ${Math.ceil(wait / 60000)} min.` };
	}
	const rarity = rollRarity(rng);
	const list = SPECIES[rarity];
	const species = list[Math.floor(rng() * list.length)];
	const pet = blankPet(species, rarity);
	return {
		pet,
		profile: { ...current, carrots: current.carrots - HATCH_COST, lastHatchAt: new Date(now) },
		message: `🥚 A **${rarity}** **${species}** wiggled out of the egg. It costs ${HATCH_COST} carrots to keep the nest cozy.`,
	};
}

function care(profile, pet, now, rng = Math.random) {
	if (!pet) return { error: "none", message: "You don't have a critter out. `c.critter hatch` starts the nest." };
	const current = { ...freshProfile(), ...profile };
	if (current.lastCareAt && now - new Date(current.lastCareAt).getTime() < CARE_COOLDOWN_MS) {
		return { error: "cooldown", message: "This critter was just fussed over. Let the pats settle." };
	}
	let fishNote = "";
	let fish = current.fish;
	let happiness = Math.min(100, pet.happiness + 8);
	if (fish > 0) {
		fish -= 1;
		happiness = Math.min(100, happiness + 7);
		fishNote = " A fish from the golem made the meal fancy.";
	}
	const next = applyProgress({
		...pet,
		hunger: Math.min(100, pet.hunger + 25),
		happiness,
		health: Math.min(100, pet.health + 5),
		xp: pet.xp + 5,
	});
	return {
		profile: { ...current, fish, lastCareAt: new Date(now) },
		pet: next,
		message: `🥕 You tended **${pet.species}**. Hunger and happiness went up.${fishNote} Level ${next.level}, ${next.stars} stars.`,
	};
}

function train(profile, pet, now) {
	if (!pet) return { error: "none", message: "Hatch a critter before training." };
	if (pet.sick) return { error: "sick", message: `**${pet.species}** has the ${pet.sickness || "sniffles"} and can't train. Try a potion.` };
	if (pet.hunger < 15) return { error: "hungry", message: "Too hungry to train. Offer care first." };
	const current = { ...freshProfile(), ...profile };
	if (current.lastTrainAt && now - new Date(current.lastTrainAt).getTime() < TRAIN_COOLDOWN_MS) {
		return { error: "cooldown", message: "Training just happened. Let those paws rest." };
	}
	const next = applyProgress({
		...pet,
		xp: pet.xp + 20,
		hunger: Math.max(0, pet.hunger - 10),
	});
	return {
		profile: { ...current, lastTrainAt: new Date(now) },
		pet: next,
		message: `🐰 **${pet.species}** practiced hops. Level **${next.level}**, **${next.stars}** stars, ${next.xp} xp.`,
	};
}

function busy(pet, now) {
	return Boolean(pet?.busyUntil && new Date(pet.busyUntil).getTime() > now);
}

function startExplore(pet, now) {
	if (!pet) return { error: "none", message: "Hatch a critter before sending it out." };
	if (pet.sick) return { error: "sick", message: `**${pet.species}** is too sniffly to leave the burrow.` };
	if (busy(pet, now)) return { error: "busy", message: "That critter is already out." };
	return {
		pet: { ...pet, busyUntil: new Date(now + EXPLORE_MS), busyKind: "explore" },
		message: `**${pet.species}** hopped out to explore. Check back in 10 minutes with \`c.critter collect\`.`,
	};
}

function exploreReward(pet, forage = 0) {
	const base = (RARITY_CARROTS[pet.rarity] || 4) * (pet.level || 1);
	return base + forage;
}

function collectExplore(pet, now, rng = Math.random, forage = 0) {
	if (!pet || pet.busyKind !== "explore") {
		return { error: "idle", message: "This critter isn't out exploring." };
	}
	const wait = msUntil(pet.busyUntil, now);
	if (wait > 0) {
		return { error: "early", message: `Still sniffing around. About ${Math.ceil(wait / 60000)} min left.` };
	}
	const carrots = exploreReward(pet, forage);
	const gotSick = rng() < 0.08;
	const next = applyProgress({
		...pet,
		busyUntil: null,
		busyKind: null,
		xp: pet.xp + 10,
		sick: gotSick || pet.sick,
		sickness: gotSick ? SICKNESSES[Math.floor(rng() * SICKNESSES.length)] : pet.sickness,
	});
	return {
		pet: next,
		carrots,
		message: `**${pet.species}** came home with **${carrots}** carrots.${gotSick ? ` It caught ${next.sickness}.` : ""}`,
	};
}

function startAdventure(pets, now) {
	if (!pets || pets.length < 2) return { error: "need_group", message: "A group adventure needs 2 to 4 of your critters." };
	if (pets.length > 4) return { error: "too_many", message: "Four critters fill the path. Leave the rest in the burrow." };
	if (pets.some((pet) => pet.sick)) return { error: "sick", message: "A sick critter has to stay home. Use a potion first." };
	if (pets.some((pet) => busy(pet, now))) return { error: "busy", message: "One of those critters is already out." };
	const until = new Date(now + ADVENTURE_MS);
	return {
		pets: pets.map((pet) => ({ ...pet, busyUntil: until, busyKind: "adventure" })),
		message: `The group hopped off together. Collect them in 15 minutes with \`c.critter collect\`.`,
	};
}

function collectAdventure(pets, now, { partnered = false } = {}) {
	if (!pets?.length || pets.some((pet) => pet.busyKind !== "adventure")) {
		return { error: "idle", message: "No group adventure is out right now." };
	}
	const wait = Math.max(...pets.map((pet) => msUntil(pet.busyUntil, now)));
	if (wait > 0) return { error: "early", message: `The group is still on the path. About ${Math.ceil(wait / 60000)} min left.` };
	const bonus = partnered ? 2 : 1;
	const carrots = pets.reduce((sum, pet) => sum + exploreReward(pet, 0), 0) * bonus;
	return {
		pets: pets.map((pet) => applyProgress({ ...pet, busyUntil: null, busyKind: null, xp: pet.xp + 15 })),
		carrots,
		message: `The group tumbled home with **${carrots}** carrots.${partnered ? " The ring bonus doubled the pouch." : ""}`,
	};
}

function raidStrike(pet, boss, { alreadyHit = false, rng = Math.random } = {}) {
	if (alreadyHit) return { error: "already_hit", message: "You already struck today's raid. Come back tomorrow." };
	if (!pet) return { error: "none", message: "Bring a critter to the raid." };
	if (pet.sick) return { error: "sick", message: "A sick critter can't join the raid." };
	if (!boss || boss.hp <= 0) return { error: "defeated", message: "Today's raid boss is already napping in defeat." };
	const mult = RARITY_POWER[pet.rarity] || 1;
	const damage = Math.max(1, Math.round(pet.level * (1 + pet.stars * 0.25) * mult * 8));
	const hp = Math.max(0, boss.hp - damage);
	const gotSick = rng() < 0.12;
	const next = {
		...pet,
		xp: pet.xp + 8,
		sick: gotSick || pet.sick,
		sickness: gotSick ? "raid sniffles" : pet.sickness,
	};
	return {
		damage,
		boss: { ...boss, hp },
		pet: applyProgress(next),
		defeated: hp === 0,
		message: `**${pet.species}** thumped the ${boss.name} for **${damage}**. ${hp === 0 ? "The raid is cleared!" : `${hp} hp remains.`}${gotSick ? " The critter caught raid sniffles." : ""}`,
	};
}

function dailyBoss(dayKey) {
	const names = ["moss brute", "thistle king", "mud wyrm"];
	const index = [...dayKey].reduce((sum, char) => sum + char.charCodeAt(0), 0) % names.length;
	return { name: names[index], hp: 120, maxHp: 120, dayKey };
}

function fight(left, right, rng = Math.random) {
	if (!left || !right) return { error: "none", message: "Both bunnies need an active critter." };
	if (left.sick || right.sick) return { error: "sick", message: "A sick critter sits this fight out." };
	const power = (pet) =>
		(pet.level || 1) *
		(1 + (pet.stars || 0) * 0.25) *
		((pet.health || 1) / 100) *
		(RARITY_POWER[pet.rarity] || 1);
	const leftRoll = power(left) * (0.85 + rng() * 0.3);
	const rightRoll = power(right) * (0.85 + rng() * 0.3);
	const leftWins = leftRoll >= rightRoll;
	const winner = leftWins ? left : right;
	const loser = leftWins ? right : left;
	const loserSick = rng() < 0.2;
	const dress = (pet, won) =>
		applyProgress({
			...pet,
			xp: pet.xp + (won ? 18 : 8),
			happiness: Math.min(100, pet.happiness + (won ? 6 : 0)),
			health: Math.max(20, pet.health - (won ? 4 : 12)),
			sick: !won && loserSick ? true : pet.sick,
			sickness: !won && loserSick ? "fight bruises" : pet.sickness,
		});
	const nextLeft = dress(left, leftWins);
	const nextRight = dress(right, !leftWins);
	return {
		left: nextLeft,
		right: nextRight,
		winnerId: winner === left ? "left" : "right",
		message: `🐰 **${winner.species}** wins the thump-fight against **${loser.species}**.${loserSick ? ` ${loser.species} came home sore.` : ""}`,
	};
}

function buyPotion(profile) {
	const current = { ...freshProfile(), ...profile };
	if (current.carrots < POTION_COST) {
		return { error: "poor", message: `A carrot tonic costs **${POTION_COST}** carrots.` };
	}
	return {
		profile: { ...current, carrots: current.carrots - POTION_COST, potions: current.potions + 1 },
		message: `You bought a carrot tonic. Potions: **${current.potions + 1}**.`,
	};
}

function usePotion(profile, pet) {
	if (!pet) return { error: "none", message: "No critter to dose." };
	const current = { ...freshProfile(), ...profile };
	if (current.potions < 1) return { error: "empty", message: "No carrot tonic left. `c.critter potion buy` restocks." };
	if (!pet.sick) return { error: "healthy", message: `**${pet.species}** isn't sick.` };
	return {
		profile: { ...current, potions: current.potions - 1 },
		pet: { ...pet, sick: false, sickness: null, health: Math.min(100, pet.health + 30) },
		message: `The tonic cleared **${pet.species}**'s ${pet.sickness || "sniffles"}.`,
	};
}

function dexLine(entry) {
	return `${entry.species} · seen ${entry.timesSeen} · best ${entry.bestRarity}`;
}

function statusLine(profile, pet) {
	const current = { ...freshProfile(), ...profile };
	if (!pet) {
		return `🥕 Carrots **${current.carrots}** · potions **${current.potions}** · fish **${current.fish}**\nNo critter yet. \`c.critter hatch\` spends ${HATCH_COST} carrots.`;
	}
	const busyNote = pet.busyKind ? ` · out on a ${pet.busyKind}` : "";
	const sickNote = pet.sick ? ` · sick (${pet.sickness || "sniffles"})` : "";
	return [
		`🐰 **${pet.nickname || pet.species}** (${pet.rarity})`,
		`Level **${pet.level}** · **${pet.stars}** stars · ${pet.xp} xp`,
		`Hunger ${pet.hunger} · happiness ${pet.happiness} · health ${pet.health}${sickNote}${busyNote}`,
		`Carrots **${current.carrots}** · potions **${current.potions}** · fish **${current.fish}**`,
	].join("\n");
}

module.exports = {
	HATCH_COST,
	POTION_COST,
	STARTING_CARROTS,
	SPECIES,
	RARITY_RANK,
	freshProfile,
	rollRarity,
	betterRarity,
	applyProgress,
	hatch,
	care,
	train,
	startExplore,
	collectExplore,
	exploreReward,
	startAdventure,
	collectAdventure,
	raidStrike,
	dailyBoss,
	fight,
	buyPotion,
	usePotion,
	dexLine,
	statusLine,
	busy,
};
