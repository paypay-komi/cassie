const pets = require("./pets");

async function ensureProfile(prisma, guildId, userId) {
	return prisma.funCritterProfile.upsert({
		where: { guildId_userId: { guildId, userId } },
		create: { guildId, userId },
		update: {},
	});
}

async function saveProfile(prisma, profile, data) {
	return prisma.funCritterProfile.update({
		where: { id: profile.id },
		data,
	});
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

async function saveHatch(prisma, profile, pet) {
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
			carrots: profile.carrots,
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
	saveProfile,
	activePet,
	listPets,
	saveHatch,
	savePet,
	profilePatch,
	petPatch,
};
