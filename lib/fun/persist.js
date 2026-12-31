const pets = require("./pets");

// Critters, golems and clubs spend and earn this server's currency.
// The rules still call the amount "carrots"; this layer maps it onto c.balance.
const economy = () => require("../../db/economy");

async function moveBalance(profile, next) {
	const delta = Math.trunc(next - profile.carrots);
	if (!delta) return;
	const econ = economy();
	const note = profile.ledger || "critter";
	if (delta > 0) await econ.addBalance(profile.guildId, profile.userId, delta, note, `c.${note}`);
	else await econ.removeBalance(profile.guildId, profile.userId, -delta, note, `c.${note}`);
	profile.carrots = next;
}

async function ensureProfile(prisma, guildId, userId, ledger = "critter") {
	const econ = economy();
	await econ.getConfig(guildId);
	const row = await prisma.funCritterProfile.upsert({
		where: { guildId_userId: { guildId, userId } },
		create: { guildId, userId, carrots: 0 },
		update: {},
	});
	// Move savings from the old separate critter wallet into the server balance once.
	if (row.carrots > 0) {
		const { count } = await prisma.funCritterProfile.updateMany({ where: { id: row.id, carrots: row.carrots }, data: { carrots: 0 } });
		if (count) await econ.addBalance(guildId, userId, row.carrots, "critter", "Old critter savings");
	}
	return { ...row, carrots: await econ.getBalance(guildId, userId), ledger };
}

async function saveProfile(prisma, profile, data) {
	const { carrots, ...rest } = data;
	if (carrots != null) await moveBalance(profile, carrots);
	if (!Object.keys(rest).length) return profile;
	return prisma.funCritterProfile.update({
		where: { id: profile.id },
		data: rest,
	});
}

// Rewrite the rules' "carrots" wording into the server currency.
function inCurrency(text, config) {
	const plural = config.currencyNamePlural || config.currencyName;
	const amount = (raw) => {
		const n = Number(raw);
		return `${config.currencySymbol ? `${config.currencySymbol} ` : ""}**${n.toLocaleString()}** ${n === 1 ? config.currencyName : plural}`;
	};
	return String(text)
		.replace(/(?:🥕 )?Carrots \*\*(\d+)\*\*/g, (_, n) => `Balance ${amount(n)}`)
		.replace(/Your carrots: \*\*(\d+)\*\*/g, (_, n) => `Balance: ${amount(n)}`)
		.replace(/\*\*(\d+)\*\* carrots/g, (_, n) => amount(n))
		.replace(/(\d+) carrots/g, (_, n) => amount(n))
		.replace(/You have \*\*(\d+)\*\*/g, (_, n) => `You have ${amount(n)}`)
		.replace(/\bcarrots\b/g, () => plural);
}

async function activePet(prisma, profile) {
	if (profile.activePetId) {
		const chosen = await prisma.funPet.findFirst({
			where: { id: profile.activePetId, guildId: profile.guildId, ownerId: profile.userId },
		});
		if (chosen) return chosen;
	}
	return prisma.funPet.findFirst({
		where: { guildId: profile.guildId, ownerId: profile.userId },
		orderBy: { createdAt: "desc" },
	});
}

async function listPets(prisma, guildId, userId) {
	return prisma.funPet.findMany({
		where: { guildId, ownerId: userId },
		orderBy: { createdAt: "asc" },
	});
}

async function saveHatch(prisma, profile, pet, before = profile) {
	await moveBalance(before, profile.carrots);
	const created = await prisma.funPet.create({
		data: {
			guildId: profile.guildId,
			ownerId: profile.userId,
			species: pet.species,
			rarity: pet.rarity,
			level: pet.level,
			xp: pet.xp,
			stars: pet.stars,
			hunger: pet.hunger,
			happiness: pet.happiness,
			health: pet.health,
		},
	});
	const existing = await prisma.funPetDex.findUnique({
		where: {
			guildId_ownerId_species: {
				guildId: profile.guildId,
				ownerId: profile.userId,
				species: pet.species,
			},
		},
	});
	if (existing) {
		await prisma.funPetDex.update({
			where: { id: existing.id },
			data: {
				timesSeen: existing.timesSeen + 1,
				bestRarity: pets.betterRarity(existing.bestRarity, pet.rarity),
			},
		});
	} else {
		await prisma.funPetDex.create({
			data: {
				guildId: profile.guildId,
				ownerId: profile.userId,
				species: pet.species,
				bestRarity: pet.rarity,
			},
		});
	}
	await prisma.funCritterProfile.update({
		where: { id: profile.id },
		data: {
			lastHatchAt: profile.lastHatchAt,
			activePetId: profile.activePetId || created.id,
		},
	});
	return created;
}

async function savePet(prisma, pet, data) {
	return prisma.funPet.update({ where: { id: pet.id }, data });
}

function profilePatch(next) {
	return {
		carrots: next.carrots,
		potions: next.potions,
		fish: next.fish,
		lastCareAt: next.lastCareAt,
		lastTrainAt: next.lastTrainAt,
		lastHatchAt: next.lastHatchAt,
	};
}

function petPatch(next) {
	return {
		level: next.level,
		xp: next.xp,
		stars: next.stars,
		hunger: next.hunger,
		happiness: next.happiness,
		health: next.health,
		sick: next.sick,
		sickness: next.sickness,
		busyUntil: next.busyUntil,
		busyKind: next.busyKind,
	};
}

module.exports = {
	ensureProfile,
	inCurrency,
	saveProfile,
	activePet,
	listPets,
	saveHatch,
	savePet,
	profilePatch,
	petPatch,
};

// Load the server currency for a fun command and return a reply builder that uses it.
async function currencyReplies(message, build) {
	const config = await economy().getConfig(message.guildId);
	return {
		config,
		text: (value) => inCurrency(value, config),
		reply: (value, accent) => build(inCurrency(value, config), accent),
		async disabled() {
			const { renderGuildThemeMessage } = require("../themes");
			return renderGuildThemeMessage(message.client.db.prisma, message.guildId, "economyDisabled");
		},
	};
}
module.exports.currencyReplies = currencyReplies;
