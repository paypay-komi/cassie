const test = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");

const text = require("../lib/fun/text");
const games = require("../lib/fun/games");
const social = require("../lib/fun/social");
const pets = require("../lib/fun/pets");
const clubs = require("../lib/fun/clubs");
const golems = require("../lib/fun/golems");
const animals = require("../lib/fun/animals");
const images = require("../lib/fun/images");
const memes = require("../lib/fun/memes");

function seq(values) {
	let index = 0;
	return () => values[index++] ?? 0;
}

test("choose splits pipes and or, and refuses one option", () => {
	assert.deepEqual(text.parseChoices("tea | carrots"), ["tea", "carrots"]);
	assert.deepEqual(text.parseChoices("nap or binky"), ["nap", "binky"]);
	assert.equal(text.parseChoices("only one").length < 2, true);
	assert.equal(text.choose(["a", "b"], seq([0.9])), "b");
});

test("ship score ignores order and banana stays put", () => {
	assert.equal(text.shipScore("Clover", "Thistle"), text.shipScore("thistle", "clover"));
	assert.equal(text.shipScore("a", "b") >= 0 && text.shipScore("a", "b") <= 100, true);
	assert.equal(text.bananaCm("bunny-1"), text.bananaCm("bunny-1"));
	assert.notEqual(text.bananaCm("bunny-1"), text.bananaCm("bunny-2"));
	assert.match(text.bananaLine(text.bananaCm("bunny-1")), /ear|carrot|burrow|produce|snack/i);
});

test("spongify alternates case and fortune stays in the jar", () => {
	assert.equal(text.spongify("hello"), "hElLo");
	assert.equal(text.fortune(seq([0])), text.FORTUNES[0]);
	assert.equal(text.pickFact(text.CAT_FACTS, seq([0])), text.CAT_FACTS[0]);
	assert.equal(text.pickFact(text.DOG_FACTS, seq([0])), text.DOG_FACTS[0]);
});

test("komi note is rare, wholesome, and does not ping", () => {
	assert.equal(text.rareKomiNote(seq([0])).includes("Komi"), true);
	assert.equal(text.rareKomiNote(seq([0])).includes("<@"), false);
	assert.equal(text.rareKomiNote(seq([0.5])), null);
	assert.match(text.KOMI_NOTE, /thank you, Komi/i);
});

test("smash vote switches without double counting", () => {
	const first = text.castSmashVote(null, "smash", { smash: 0, pass: 0 });
	assert.equal(first.tally.smash, 1);
	const again = text.castSmashVote("smash", "smash", first.tally);
	assert.equal(again.error, "repeat");
	const swapped = text.castSmashVote("smash", "pass", first.tally);
	assert.deepEqual(swapped.tally, { smash: 0, pass: 1 });
	assert.equal(text.smashPass(seq([0.1])).verdict, "smash");
	assert.equal(text.smashPass(seq([0.9])).verdict, "pass");
});

test("hangman and guess number track wins, losses, and lives", () => {
	games.resetSessions();
	const started = games.startHangman("chan", seq([0]));
	const word = started.state.word;
	let state = started.state;
	for (const letter of new Set(word)) {
		const result = games.guessLetter(state, letter);
		state = result.state;
	}
	assert.equal(state.won, true);
	const repeat = games.guessLetter(state, "z");
	assert.equal(repeat.error, "done");
	const bad = games.guessLetter(games.newHangman(seq([0]), "hop"), "z");
	assert.equal(bad.state.wrong, 1);
	assert.equal(games.guessLetter(bad.state, "z").error, "repeat");

	games.resetSessions();
	const round = games.newGuess(seq([0.5]), { min: 1, max: 100, maxAttempts: 2 });
	const high = games.guessNumber(round, round.secret + 1);
	assert.equal(high.hint, "high");
	const win = games.guessNumber(high.state, round.secret);
	assert.equal(win.state.won, true);
	const lost = games.guessNumber(
		{ ...round, attempts: 1, maxAttempts: 2, secret: 10 },
		1,
	);
	assert.equal(lost.state.done, true);
	assert.equal(lost.state.won, false);
	assert.equal(games.playGuess("missing", "nope").error, "none");
});

test("love tree, letters, and the carrot ring enforce their gates", () => {
	const day = 20_000;
	const now = day * 86400000 + 1000;
	const first = social.waterTree(null, now, { partnered: false });
	assert.equal(first.tree.drops, 1);
	assert.equal(social.waterTree(first.tree, now + 1000).error, "already_watered");
	const later = social.waterTree(
		{ ...first.tree, streak: 2 },
		now + 86400000,
		{ partnered: true },
	);
	assert.equal(later.tree.streak, 3);
	assert.ok(later.gained >= 3);
	assert.equal(social.zoneFor(30).name, "moonlit serverstash");

	assert.equal(social.composeLetter({ fromId: "a", toId: "a", kind: "love", body: "hi" }).error, "self");
	assert.equal(social.composeLetter({ fromId: "a", toId: "b", kind: "nope", body: "hi" }).error, "kind");
	assert.equal(social.composeLetter({ fromId: "a", toId: "b", kind: "love", body: "x".repeat(501) }).error, "long");
	const letter = social.composeLetter({ fromId: "a", toId: "b", kind: "christmas", body: "warm paws" });
	assert.equal(letter.letter.kind, "christmas");
	assert.equal(social.markRead(letter.letter, "a").error, "not_yours");
	assert.equal(social.markRead(letter.letter, "b").letter.readAt instanceof Date, true);
	assert.equal(social.parseMailArgs(["box"], null).action, "box");
	assert.equal(social.parseMailArgs(["christmas", "hello"], "b").kind, "christmas");

	assert.equal(social.offerRing({ fromId: "a", toId: "a", existing: [] }).error, "self");
	const offer = social.offerRing({ fromId: "a", toId: "b", existing: [] });
	assert.equal(offer.record.status, "pending");
	assert.equal(social.respondRing(offer.record, "a", true).error, "not_target");
	const bonded = social.respondRing(offer.record, "b", true, now);
	assert.equal(bonded.record.status, "bonded");
	assert.equal(social.breakRing(bonded.record, "c").error, "not_partner");
	assert.equal(social.breakRing(bonded.record, "a").record.status, "broken");
	assert.equal(
		social.offerRing({ fromId: "a", toId: "c", existing: [bonded.record] }).error,
		"already_bonded",
	);
});

test("critter hatch, care, train, explore, raid, fight, and potions", () => {
	const now = Date.UTC(2026, 11, 14);
	const poor = pets.hatch({ carrots: 0 }, now, seq([0, 0]));
	assert.equal(poor.error, "poor");
	const hatched = pets.hatch(pets.freshProfile(), now, seq([0, 0]));
	assert.equal(hatched.pet.rarity, "common");
	assert.equal(hatched.profile.carrots, pets.STARTING_CARROTS - pets.HATCH_COST);
	assert.equal(pets.hatch(hatched.profile, now + 1000, seq([0, 0])).error, "cooldown");
	assert.equal(pets.rollRarity(seq([0.99])), "legendary");

	const cared = pets.care(hatched.profile, hatched.pet, now + 10);
	assert.ok(cared.pet.hunger > hatched.pet.hunger);
	assert.equal(pets.care(cared.profile, cared.pet, now + 20).error, "cooldown");

	const sick = { ...hatched.pet, sick: true, sickness: "sniffles", hunger: 50 };
	assert.equal(pets.train(hatched.profile, sick, now).error, "sick");
	const hungry = pets.train(hatched.profile, { ...hatched.pet, hunger: 5 }, now);
	assert.equal(hungry.error, "hungry");
	const trained = pets.train(hatched.profile, { ...hatched.pet, hunger: 40, xp: 39 }, now);
	assert.equal(trained.pet.level, 2);

	assert.equal(pets.startExplore(sick, now).error, "sick");
	const exploring = pets.startExplore(hatched.pet, now);
	assert.equal(pets.collectExplore(exploring.pet, now + 1000).error, "early");
	const home = pets.collectExplore(exploring.pet, now + 11 * 60 * 1000, seq([0.99, 0]), 2);
	assert.ok(home.carrots > 0);

	const group = pets.startAdventure([hatched.pet, { ...hatched.pet, species: "lop" }], now);
	assert.equal(group.pets.length, 2);
	assert.equal(pets.startAdventure([hatched.pet], now).error, "need_group");

	const boss = pets.dailyBoss("2026-12-14");
	const hit = pets.raidStrike(trained.pet, boss, { rng: seq([0.99]) });
	assert.ok(hit.damage > 0);
	assert.equal(pets.raidStrike(trained.pet, boss, { alreadyHit: true }).error, "already_hit");

	const bout = pets.fight(hatched.pet, { ...hatched.pet, species: "lop", level: 1 }, seq([0, 0.99, 0.99]));
	assert.ok(bout.winnerId === "left" || bout.winnerId === "right");
	assert.equal(pets.fight(sick, hatched.pet).error, "sick");
	assert.equal(pets.usePotion(pets.freshProfile(), hatched.pet).error, "healthy");
	assert.equal(pets.usePotion({ potions: 0 }, sick).error, "empty");
	assert.equal(pets.usePotion(pets.freshProfile(), sick).pet.sick, false);
	assert.equal(pets.buyPotion({ carrots: 0 }).error, "poor");
});

test("club ranks, bank, storage, and skills", () => {
	const made = clubs.createClub({ name: "Clover Patch", ownerId: "a", taken: false, alreadyInClub: false });
	assert.equal(made.club.nameKey, "clover patch");
	assert.equal(clubs.createClub({ name: "no", ownerId: "a" }).error, "name");
	assert.equal(clubs.createClub({ name: "Clover Patch", ownerId: "b", taken: true }).error, "taken");
	const owner = { userId: "a", rank: "owner" };
	const member = { userId: "b", rank: "member" };
	assert.equal(clubs.deposit({ member: null, profile: { carrots: 5 }, amount: 1 }).error, "not_member");
	assert.equal(clubs.deposit({ member, profile: { carrots: 1 }, amount: 5 }).error, "poor");
	assert.equal(clubs.deposit({ member, profile: { carrots: 8 }, amount: 5 }).carrots, 3);
	assert.equal(clubs.withdraw({ member, bank: 10, amount: 4 }).error, "rank");
	assert.equal(clubs.withdraw({ member: owner, bank: 3, amount: 4 }).error, "short");
	assert.equal(clubs.withdraw({ member: owner, bank: 10, amount: 4 }).bankDelta, -4);
	assert.equal(clubs.setRank({ actor: member, target: owner, rank: "officer" }).error, "rank");
	assert.equal(clubs.setRank({ actor: owner, target: member, rank: "officer" }).rank, "officer");
	assert.equal(clubs.addItem({ member, name: "clover", qty: 2 }).name, "clover");
	assert.equal(clubs.takeItem({ member, have: 5, qty: 1 }).error, "rank");
	assert.equal(clubs.takeItem({ member: owner, have: 1, qty: 2 }).error, "short");
	assert.equal(clubs.trainSkill({ bank: 10, skills: {} }, owner, "forage").error, "poor");
	const skilled = clubs.trainSkill({ bank: 40, skills: { forage: 0 } }, owner, "forage");
	assert.equal(skilled.club.skills.forage, 1);
	assert.equal(clubs.leave(owner).error, "owner");
	assert.equal(clubs.leave(member).ok, true);
	assert.equal(clubs.disband(member).error, "rank");
	assert.equal(clubs.acceptRequest({ actor: member, request: { status: "pending", userId: "c" } }).error, "rank");
	const rows = clubs.leaderboard([{ name: "b", bank: 1 }, { name: "a", bank: 5 }]);
	assert.equal(rows[0].name, "a");
});

test("golems harvest on a cooldown and cores cost carrots", () => {
	const now = Date.UTC(2026, 11, 14, 12);
	const mining = golems.createGolem("mine").golem;
	assert.equal(mining.kind, "mining");
	assert.equal(golems.createGolem("nope").error, "kind");
	const first = golems.harvest(mining, now);
	assert.equal(first.amount, 4);
	assert.equal(golems.harvest(first.golem, now + 1000).error, "cooldown");
	const fisher = { ...golems.createGolem("fish").golem, cores: 2, level: 2 };
	assert.equal(golems.yieldFor(fisher), 8);
	assert.equal(golems.addCore(mining, { carrots: 0 }).error, "poor");
	const cored = golems.addCore({ ...mining, cores: 1 }, { carrots: 25, fish: 0 });
	assert.equal(cored.golem.cores, 2);
	assert.equal(golems.addCore({ ...mining, cores: 5 }, { carrots: 100 }).error, "full");
	const pouch = golems.collect({ ...first.golem, kind: "fisherman", stored: 3 }, { carrots: 1, fish: 1 });
	assert.equal(pouch.profile.fish, 4);
	assert.equal(golems.collect({ ...mining, stored: 0 }, { carrots: 0, fish: 0 }).error, "empty");
});

test("animal facts and photo payload parsing stay offline", () => {
	for (const species of Object.keys(animals.FACTS)) {
		assert.ok(animals.pickFact(species, () => 0).length > 10);
	}
	assert.match(animals.commonsSearchUrl("otter"), /commons\.wikimedia\.org/);
	assert.equal(animals.photoUrlFromPayload("dog", { message: "https://example.com/dog.jpg" }), "https://example.com/dog.jpg");
	assert.equal(animals.photoUrlFromPayload("fox", { image: "https://example.com/fox.jpg" }), "https://example.com/fox.jpg");
	assert.equal(
		animals.photoUrlFromPayload("panda", { query: { pages: { 1: { thumbnail: { source: "https://example.com/p.jpg" } } } } }),
		"https://example.com/p.jpg",
	);
});

test("image effects flip, flop, gif loop, and memes", async () => {
	const raw = Buffer.alloc(32 * 32 * 3);
	raw[0] = 255;
	raw[1] = 255;
	raw[2] = 255;
	const png = await sharp(raw, { raw: { width: 32, height: 32, channels: 3 } }).png().toBuffer();
	const flipped = await images.applyEffect(png, "flip");
	const flipPx = await sharp(flipped.buffer).raw().toBuffer();
	assert.ok(flipPx[0] < 250, "top pixel should have moved");
	const flopped = await images.applyEffect(png, "flop");
	const flopPx = await sharp(flopped.buffer).removeAlpha().raw().toBuffer();
	assert.ok(flopPx[31 * 3] > 200);
	const gray = await images.applyEffect(png, "grayscale");
	assert.equal(gray.buffer.slice(0, 8).toString("hex").startsWith("89504e47") || gray.ext === "png", true);
	for (const name of ["blur", "pixelate", "sepia", "invert", "magik", "explode", "implode"]) {
		const out = await images.applyEffect(png, name);
		assert.equal(out.ext, "png", name);
		assert.ok(out.buffer.length > 20, name);
	}
	const spun = await images.applyEffect(png, "spin");
	assert.equal(spun.buffer.slice(0, 6).toString(), "GIF89a");
	const meta = await sharp(spun.buffer, { animated: true }).metadata();
	assert.ok(meta.pages >= 2);
	const reversed = await images.applyEffect(spun.buffer, "reverse");
	assert.equal(reversed.ext, "gif");
	const frozen = await images.applyEffect(spun.buffer, "freeze");
	const freezeMeta = await sharp(frozen.buffer, { animated: true }).metadata();
	assert.equal(freezeMeta.loop, 1);
	const thawed = await images.applyEffect(frozen.buffer, "unfreeze");
	const thawMeta = await sharp(thawed.buffer, { animated: true }).metadata();
	assert.equal(thawMeta.loop, 0);
	assert.equal((await images.applyEffect(png, "reverse")).error, "not_gif");

	const caption = await memes.addCaption(png, "hop");
	const before = await sharp(png).metadata();
	const after = await sharp(caption).metadata();
	assert.ok(after.height > before.height);
	const crop = memes.captionCrop(220, 100);
	assert.equal(crop.lookedLikeCaption, true);
	assert.equal(memes.captionCrop(10, 100).lookedLikeCaption, false);
	const popped = await memes.removeCaption(caption);
	assert.ok(popped.buffer.length > 20);
	assert.equal(memes.parseTweet(["dark", "verified", "carrots"]).theme, "dark");
	assert.equal(memes.parseTweet(["dark", "verified", "carrots"]).verified, true);
	const pair = memes.parseEmojiPair("😀 🐰");
	assert.equal(pair.length, 2);
	assert.match(memes.twemojiUrl("🐰"), /72x72/);
	const custom = memes.parseEmojiPair("<:hop:123> <:bun:456>");
	assert.equal(custom[0].id, "123");
	const red = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).png().toBuffer();
	const blue = await sharp({ create: { width: 8, height: 8, channels: 3, background: "blue" } }).png().toBuffer();
	const mixed = await memes.mixBuffers(red, blue);
	const mixPx = await sharp(mixed).removeAlpha().raw().toBuffer();
	assert.ok(mixPx[0] > 40 && mixPx[2] > 40);
	const bonk = await memes.bonkCard(png, memes.nextBonk(2));
	assert.equal(memes.nextBonk(2), 3);
	assert.ok(bonk.length > 20);
	const pet = await memes.petpet(png);
	assert.equal(pet.slice(0, 6).toString(), "GIF89a");
	assert.equal((await memes.matchAvatars([png])).error, "count");
	const matched = await memes.matchAvatars([png, png]);
	assert.ok(matched.buffer.length > 20);
});

test("new fun commands load with slash off and do not collide", () => {
	const names = [
		"choose", "ship", "fortune", "banana", "spongify", "catfact", "dogfact",
		"hangman", "guessnumber", "smashpass", "imgfx", "meme", "wedring",
		"lovetree", "lovemail", "critter", "funclub", "golem",
	];
	for (const name of names) {
		const cmd = require(`../commands/text/${name}.js`);
		assert.equal(cmd.name, name);
		assert.equal(cmd.slash, false);
		assert.equal(typeof cmd.execute, "function");
	}
	// c.pickmember belongs to the utility chunk. choose uses pickoption instead.
	assert.deepEqual(require("../commands/text/choose.js").aliases, ["pickoption"]);
	for (const species of ["dog", "dolphin", "duck", "fox", "otter", "panda", "parrot", "penguin", "raccoon", "snake", "turtle"]) {
		const cmd = require(`../commands/text/animalstuff/${species}.js`);
		assert.equal(cmd.parent, "animal");
		assert.equal(cmd.slash, false);
		assert.equal(cmd.name, species);
	}
	const buttons = require("../events/funButtons.js");
	assert.equal(typeof buttons.execute, "function");
});
