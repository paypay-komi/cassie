const { CATEGORY, PERMS, say, needGuild } = require("../../lib/fun/present");
const pets = require("../../lib/fun/pets");
const persist = require("../../lib/fun/persist");
const { partneredWith } = require("../../lib/fun/social");

const HELP = [
	"🐰 **Critters**",
	"`hatch` · `dex` · `list` · `use <n>` · `care` · `train`",
	"`explore` · `adventure` · `collect` · `raid` · `fight @user`",
	"`potion buy` · `potion use`",
].join("\n");

function dayKey(now) {
	return new Date(now).toISOString().slice(0, 10);
}

module.exports = {
	commandId: "fd58068b-f206-4c51-9be1-1dbf3e028669",
	name: "critter",
	aliases: ["hatchling"],
	slash: false,
	description: "Hatch a critter, care for it, and send it on burrow adventures. c.pet is still the action.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}critter hatch",
	examples: ["{prefix}critter status", "{prefix}critter explore", "{prefix}critter raid"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(say(guildError));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(say("The burrow ledger is asleep."));
		const sub = String(args[0] || "status").toLowerCase();
		const now = Date.now();
		let profile = await persist.ensureProfile(prisma, message.guildId, message.author.id);

		if (sub === "help") return message.reply(say(HELP));

		if (sub === "hatch") {
			const result = pets.hatch(profile, now, Math.random);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			profile = { ...profile, ...result.profile };
			await persist.saveHatch(prisma, profile, result.pet);
			return message.reply(say(result.message));
		}

		if (sub === "dex") {
			const rows = await prisma.funPetDex.findMany({
				where: { guildId: profile.guildId, ownerId: profile.userId },
				orderBy: { species: "asc" },
			});
			if (!rows.length) return message.reply(say("Your dex is empty. `c.critter hatch` fills the first page."));
			return message.reply(say(`🐰 **Critter dex**\n${rows.map(pets.dexLine).join("\n")}`));
		}

		if (sub === "list") {
			const rows = await persist.listPets(prisma, profile.guildId, profile.userId);
			if (!rows.length) return message.reply(say("No critters yet. `c.critter hatch`."));
			const lines = rows.map((pet, index) => `${index + 1}. ${pet.species} (${pet.rarity}) lv${pet.level}${pet.id === profile.activePetId ? " · active" : ""}`);
			return message.reply(say(`🐰 **Your critters**\n${lines.join("\n")}\n\`c.critter use <n>\` picks the active one.`));
		}

		if (sub === "use") {
			const index = Number(args[1]) - 1;
			const rows = await persist.listPets(prisma, profile.guildId, profile.userId);
			const pet = rows[index];
			if (!pet) return message.reply(say("That number isn't on your list. `c.critter list`."));
			await persist.saveProfile(prisma, profile, { activePetId: pet.id });
			return message.reply(say(`**${pet.species}** is your active critter.`));
		}

		const pet = await persist.activePet(prisma, profile);

		if (sub === "status") return message.reply(say(pets.statusLine(profile, pet)));

		if (sub === "care" || sub === "train") {
			const result = sub === "care" ? pets.care(profile, pet, now) : pets.train(profile, pet, now);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await persist.saveProfile(prisma, profile, persist.profilePatch(result.profile));
			await persist.savePet(prisma, pet, persist.petPatch(result.pet));
			return message.reply(say(result.message));
		}

		if (sub === "explore") {
			const result = pets.startExplore(pet, now);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await persist.savePet(prisma, pet, persist.petPatch(result.pet));
			return message.reply(say(result.message));
		}

		if (sub === "adventure") {
			const rows = await persist.listPets(prisma, profile.guildId, profile.userId);
			const picked = rows.filter((row) => !row.busyKind).slice(0, 4);
			const result = pets.startAdventure(picked, now);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			for (let i = 0; i < picked.length; i++) {
				await persist.savePet(prisma, picked[i], persist.petPatch(result.pets[i]));
			}
			return message.reply(say(result.message));
		}

		if (sub === "collect") {
			if (pet?.busyKind === "adventure") {
				const rows = await prisma.funPet.findMany({
					where: { guildId: profile.guildId, ownerId: profile.userId, busyKind: "adventure" },
				});
				const bonds = await prisma.funLifePartner.findMany({
					where: { guildId: profile.guildId, OR: [{ userA: profile.userId }, { userB: profile.userId }] },
				});
				const result = pets.collectAdventure(rows, now, { partnered: Boolean(partneredWith(bonds, profile.userId)) });
				if (result.error) return message.reply(say(`🥕 ${result.message}`));
				for (let i = 0; i < rows.length; i++) {
					await persist.savePet(prisma, rows[i], persist.petPatch(result.pets[i]));
				}
				await persist.saveProfile(prisma, profile, { carrots: profile.carrots + result.carrots });
				return message.reply(say(result.message));
			}
			const club = await prisma.funClubMember.findUnique({ where: { guildId_userId: { guildId: profile.guildId, userId: profile.userId } } });
			let forage = 0;
			if (club) {
				const row = await prisma.funClub.findUnique({ where: { id: club.clubId } });
				forage = row?.skills?.forage || 0;
			}
			const result = pets.collectExplore(pet, now, Math.random, forage);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await persist.savePet(prisma, pet, persist.petPatch(result.pet));
			await persist.saveProfile(prisma, profile, { carrots: profile.carrots + result.carrots });
			return message.reply(say(result.message));
		}

		if (sub === "raid") {
			const key = dayKey(now);
			let boss = await prisma.funRaid.findUnique({ where: { guildId_dayKey: { guildId: profile.guildId, dayKey: key } } });
			if (!boss) {
				const rolled = pets.dailyBoss(key);
				boss = await prisma.funRaid.create({
					data: { guildId: profile.guildId, dayKey: key, name: rolled.name, hp: rolled.hp, maxHp: rolled.maxHp },
				});
			}
			const already = await prisma.funRaidHit.findUnique({
				where: { guildId_dayKey_userId: { guildId: profile.guildId, dayKey: key, userId: profile.userId } },
			});
			const result = pets.raidStrike(pet, boss, { alreadyHit: Boolean(already) });
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funRaid.update({ where: { id: boss.id }, data: { hp: result.boss.hp } });
			await prisma.funRaidHit.create({
				data: { guildId: profile.guildId, dayKey: key, userId: profile.userId, damage: result.damage },
			});
			await persist.savePet(prisma, pet, persist.petPatch(result.pet));
			return message.reply(say(result.message));
		}

		if (sub === "fight") {
			const target = message.mentions?.users?.first?.();
			if (!target) return message.reply(say("Mention a bunny to thump-fight. `c.critter fight @friend`."));
			if (target.id === message.author.id) return message.reply(say("Your critter won't fight itself."));
			const otherProfile = await persist.ensureProfile(prisma, message.guildId, target.id);
			const other = await persist.activePet(prisma, otherProfile);
			const result = pets.fight(pet, other);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await persist.savePet(prisma, pet, persist.petPatch(result.left));
			await persist.savePet(prisma, other, persist.petPatch(result.right));
			return message.reply(say(result.message));
		}

		if (sub === "potion") {
			const action = String(args[1] || "use").toLowerCase();
			const result = action === "buy" ? pets.buyPotion(profile) : pets.usePotion(profile, pet);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await persist.saveProfile(prisma, profile, persist.profilePatch(result.profile));
			if (result.pet) await persist.savePet(prisma, pet, persist.petPatch(result.pet));
			return message.reply(say(result.message));
		}

		return message.reply(say(HELP));
	},
};
