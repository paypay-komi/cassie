const test = require("node:test");
const assert = require("node:assert/strict");
const levels = require("../lib/levels");
const curve = require("../lib/levelmod/curve");
const award = require("../lib/levelmod/award");
const periods = require("../lib/levelmod/periods");
const tags = require("../lib/levelmod/tags");
const purge = require("../lib/levelmod/purge");
const cases = require("../lib/levelmod/cases");
const roles = require("../lib/levelmod/roles");
const builder = require("../lib/levelmod/builder");
const access = require("../lib/levelmod/access");
const defaults = require("../lib/levelmod/defaults");
const easter = require("../lib/levelmod/easter");
const { levelCardSvg } = require("../lib/levelmod/image");

test("legacy hop curve matches Cassie's existing formula", () => {
	const settings = { curve: "legacy", curveMultiplier: 1 };
	for (const level of [0, 1, 5, 20]) {
		assert.equal(curve.xpToNext(settings, level), levels.xpToNext(level));
	}
	assert.equal(curve.totalXpForLevel(settings, 3), levels.totalXpForLevel(3));
});

test("linear, flat, and exponential curves plus a multiplier", () => {
	assert.equal(curve.xpToNext({ curve: "linear", linearStep: 100, curveMultiplier: 2 }, 4), 200);
	assert.equal(curve.xpToNext({ curve: "flat", flatXp: 80, curveMultiplier: 1 }, 9), 80);
	const exp = curve.xpToNext({ curve: "exponential", expBase: 80, expGrowth: 1.2, curveMultiplier: 1 }, 0);
	assert.equal(exp, 80);
	const later = curve.xpToNext({ curve: "exponential", expBase: 80, expGrowth: 2, curveMultiplier: 1 }, 3);
	assert.equal(later, 640);
});

test("max level cap stops further hops and set-level math lands on the boundary", () => {
	const settings = { curve: "flat", flatXp: 100, curveMultiplier: 1, maxLevel: 2 };
	assert.equal(curve.totalXpForLevel(settings, 2), 200);
	const capped = curve.applyGain(settings, 180, 50);
	assert.equal(capped.xp, 200);
	assert.equal(capped.gain, 20);
	assert.equal(capped.capped, true);
	assert.equal(curve.applyGain(settings, 200, 10).gain, 0);
	assert.equal(curve.xpForExactLevel(settings, 2), 200);
	const progress = curve.xpForProgress(settings, 1, 40);
	assert.equal(progress, 140);
	const state = curve.levelFromTotal(settings, progress);
	assert.equal(state.level, 1);
	assert.equal(state.current, 40);
});

test("per-word hops, effort, and stack versus highest boosters", () => {
	assert.equal(award.wordXp("one two three", 2, 0, 100), 6);
	assert.equal(award.wordXp("one two three four five", 10, 0, 20), 20);
	assert.equal(award.effortBonus({ length: 120, images: 1, perChars: 50, imageBonus: 5, enabled: true }), 7);
	assert.equal(award.effortBonus({ length: 120, images: 1, enabled: false }), 0);
	assert.equal(award.combineMultipliers([2, 1.5], "stack"), 3);
	assert.equal(award.combineMultipliers([2, 1.5], "highest"), 2);
});

test("channel toggles, cooldowns, voice crowd, and anti-AFK", () => {
	const settings = { xpThreads: false, xpForums: true, xpTextInVoice: false, xpSlash: false };
	assert.equal(award.channelAllowed(settings, { thread: true }), false);
	assert.equal(award.channelAllowed(settings, { forum: true }), true);
	assert.equal(award.channelAllowed(settings, { textInVoice: true }), false);
	assert.equal(award.channelAllowed(settings, { slash: true }), false);
	assert.equal(award.cooldownOpen(1_000, 500), false);
	assert.equal(award.cooldownOpen(1_000, 1_000), true);
	const lonely = award.decideVoiceAward(
		{ voiceMin: 5, voiceMax: 5, voiceCooldownSec: 60, voiceMinMembers: 3, voiceAntiAfk: true, voiceAfkScale: 0.25 },
		{ seconds: 120, members: 1 },
	);
	assert.equal(lonely.skip, true);
	assert.equal(lonely.reason, "lonely");
	const afk = award.decideVoiceAward(
		{ voiceMin: 5, voiceMax: 5, voiceCooldownSec: 60, voiceMinMembers: 1, voiceAntiAfk: true, voiceAfkScale: 0.5, curve: "legacy" },
		{ seconds: 60, members: 2, selfMuted: true, totalXp: 0 },
	);
	assert.equal(afk.skip, false);
	assert.equal(afk.gain, 3);
});

test("text award respects a disabled channel and a vote boost", () => {
	const base = {
		curve: "flat",
		flatXp: 100,
		textMin: 10,
		textMax: 10,
		textCooldownSec: 60,
		textPerWord: false,
		effortEnabled: false,
		boosterMode: "stack",
		voteBoostEnabled: true,
		voteBoostMultiplier: 2,
		xpThreads: true,
	};
	const skipped = award.decideTextAward(base, {
		thread: true,
		xpThreads: false,
		content: "hi",
		now: 10,
		lastUntil: 0,
		totalXp: 0,
		rng: () => 0,
	});
	assert.equal(skipped.skip, false);
	const blocked = award.decideTextAward({ ...base, xpThreads: false }, {
		thread: true,
		content: "hi",
		now: 10,
		lastUntil: 0,
		totalXp: 0,
		rng: () => 0,
	});
	assert.equal(blocked.reason, "channel");
	const boosted = award.decideTextAward(base, {
		content: "hi",
		now: 10,
		lastUntil: 0,
		totalXp: 0,
		voteActive: true,
		rng: () => 0,
	});
	assert.equal(boosted.gain, 20);
	const until = award.boostUntil(0, 60);
	assert.equal(until.getTime(), 60 * 60 * 1000);
	assert.equal(award.voteActive(until, 1000), true);
});

test("reaction hops stay off until the burrow asks, then respect cooldown", () => {
	const off = award.decideReactionAward({ reactionXpEnabled: false }, { side: "given", now: 1, rng: () => 0 });
	assert.equal(off.skip, true);
	const cooled = award.decideReactionAward({
		reactionXpEnabled: true,
		reactionGivenMin: 2,
		reactionGivenMax: 2,
		reactionGivenCooldownSec: 30,
		curve: "legacy",
	}, { side: "given", now: 1_000, lastUntil: 5_000, totalXp: 0, rng: () => 0 });
	assert.equal(cooled.reason, "cooldown");
	const given = award.decideReactionAward({
		reactionXpEnabled: true,
		reactionGivenMin: 2,
		reactionGivenMax: 2,
		reactionGivenCooldownSec: 30,
		curve: "legacy",
		boosterMode: "stack",
	}, { side: "given", now: 10_000, lastUntil: 0, totalXp: 0, rng: () => 0 });
	assert.equal(given.gain, 2);
});

test("weekly and monthly buckets keep the previous period for highlights", () => {
	const now = new Date(Date.UTC(2026, 11, 14));
	assert.equal(periods.monthKey(now), "2026-12");
	assert.equal(periods.previousMonthKey(now), "2026-11");
	const week = periods.weekKey(now);
	const prev = periods.previousWeekKey(now);
	assert.notEqual(week, prev);
	assert.equal(periods.weekKey(new Date(now.getTime() + 2 * 86400000)), week);
	const bumped = periods.bumpPeriod({ userId: "a", weeklyKey: prev, weeklyXp: 40n, monthlyKey: "2026-11", monthlyXp: 9n }, 5, now);
	assert.equal(bumped.weeklyKey, week);
	assert.equal(bumped.lastWeeklyKey, prev);
	assert.equal(bumped.lastWeeklyXp, 40n);
	assert.equal(bumped.weeklyXp, 5n);
	const ranked = periods.rankPeriod([
		{ userId: "a", ...bumped },
		{ userId: "b", weeklyKey: prev, weeklyXp: 12n },
	], prev, "weekly", 10);
	assert.deepEqual(ranked.map((row) => row.userId), ["a", "b"]);
	assert.equal(periods.highlightDue("", prev, true), true);
	assert.equal(periods.highlightDue(prev, prev, true), false);
	assert.match(periods.formatHighlight("weekly", prev, ranked), /Weekly burrow board/);
});

test("level-up tags include previous, next, needed, and earned role text", () => {
	const line = tags.renderTags(
		"{user} hopped from {previous} to {level}. {needed} to go. {earned:Ribbon: {role}}",
		{ user: "<@1>", previous: 2, level: 3, next: 4, needed: 50, earned: true, role: "Carrot" },
	);
	assert.match(line, /<@1> hopped from 2 to 3/);
	assert.match(line, /Ribbon: Carrot/);
	const quiet = tags.renderTags("{earned:secret}", { earned: false });
	assert.equal(quiet, "");
	assert.equal(tags.wantsCustomAnnounce({ levelUpEmbed: true }, "hi"), true);
	assert.equal(tags.wantsCustomAnnounce({ levelUpEmbed: false, levelUpImage: false }, "{user} {level}"), false);
});

test("purge filters cover bots, commands, embeds, images, links, invites, mentions, and text shapes", () => {
	const msg = (extra) => ({ content: "", bot: false, embedCount: 0, imageCount: 0, attachmentCount: 0, mentionCount: 0, ...extra });
	assert.equal(purge.matchPurge(msg({ bot: true }), { kind: "bots" }), true);
	assert.equal(purge.matchPurge(msg({ content: "c.hop" }), { kind: "commands", prefixes: ["c."] }), true);
	assert.equal(purge.matchPurge(msg({ embedCount: 1 }), { kind: "embeds" }), true);
	assert.equal(purge.matchPurge(msg({ imageCount: 1 }), { kind: "images" }), true);
	assert.equal(purge.matchPurge(msg({ content: "see https://cassie.example" }), { kind: "links" }), true);
	assert.equal(purge.matchPurge(msg({ content: "https://discord.gg/burrow" }), { kind: "invites" }), true);
	assert.equal(purge.matchPurge(msg({ mentionCount: 1 }), { kind: "mentions" }), true);
	assert.equal(purge.matchPurge(msg({ content: "just words" }), { kind: "text" }), true);
	assert.equal(purge.matchPurge(msg({ content: "just words", imageCount: 1 }), { kind: "text" }), false);
	assert.equal(purge.matchPurge(msg({ content: "Carrot cake" }), { kind: "contains", text: "carrot" }), true);
	assert.equal(purge.matchPurge(msg({ content: "lettuce" }), { kind: "not", text: "carrot" }), true);
	assert.equal(purge.matchPurge(msg({ content: "carrot cake" }), { kind: "starts", text: "carrot" }), true);
	assert.equal(purge.matchPurge(msg({ content: "a carrot" }), { kind: "ends", text: "carrot" }), true);
	const parsed = purge.parsePurgeArgs(["contains", "\"carrot cake\"", "12"], ["c."]);
	assert.equal(parsed.spec.text, "carrot cake");
	assert.equal(parsed.spec.count, 12);
	assert.ok(purge.parsePurgeArgs(["nope"]).error);
});

test("warnings, case edits, proof pictures, mutes, and punishments", () => {
	const rows = [
		{ id: "a", type: "warn", caseNumber: 1 },
		{ id: "b", type: "ban", caseNumber: 2 },
		{ id: "c", type: "verbal_warn", caseNumber: 4 },
	];
	assert.equal(cases.pickWarn(rows).caseNumber, 4);
	assert.equal(cases.pickWarn(rows, 1).id, "a");
	assert.deepEqual(cases.clearWarnIds(rows), ["a", "c"]);
	assert.equal(cases.planCaseChange({ op: "delete" }).action, "delete");
	assert.equal(cases.planCaseChange({ reason: "  too loud  " }).reason, "too loud");
	assert.ok(cases.planCaseChange({ reason: "" }).error);
	assert.equal(cases.proofFromAttachment({ contentType: "image/png", url: "https://cdn.example/p.png" }).url, "https://cdn.example/p.png");
	assert.ok(cases.proofFromAttachment({ contentType: "text/plain", name: "note.txt", url: "x" }).error);
	const mutes = cases.activeMutes([
		{ userId: "1", communicationDisabledUntil: 500 },
		{ userId: "2", communicationDisabledUntil: 50 },
	], 100);
	assert.deepEqual(mutes.map((row) => row.userId), ["1"]);
	const list = cases.activePunishments({
		mutes,
		bans: [{ userId: "3" }],
		jailed: [{ userId: "4" }],
		tempBans: [{ userId: "5", unbanAt: 200 }],
	}, 100);
	assert.deepEqual(list.map((row) => row.kind), ["mute", "ban", "jail", "tempban"]);
});

test("colour palettes, reaction modes, mass role, nicknames, and hex", () => {
	assert.equal(roles.palette("normal").colors.length, 20);
	assert.equal(roles.palette("pastel").colors.length, 8);
	assert.equal(roles.palette("dark").colors.length, 8);
	assert.equal(roles.parseHex("#F4A7C3"), 0xf4a7c3);
	assert.equal(roles.normalizeReactionMode("grouplock"), "group-lock");
	assert.deepEqual(roles.planReaction({ mode: "persistent", action: "remove", hasRole: true }), { add: [], remove: [] });
	assert.deepEqual(
		roles.planReaction({ mode: "reverse", action: "add", hasRole: true }),
		{ add: [], remove: ["self"] },
	);
	assert.deepEqual(
		roles.planReaction({ mode: "group-lock", action: "add", hasRole: false, siblingRoleIds: ["b"] }),
		{ add: ["self"], remove: ["b"] },
	);
	assert.deepEqual(roles.planMassRole([
		{ id: "1", roleIds: [], manageable: true },
		{ id: "2", roleIds: ["r"], bot: true },
		{ id: "3", roleIds: ["r"], manageable: true },
	], "r", "remove"), ["3"]);
	assert.equal(roles.planNick("clear").nick, null);
	assert.ok(roles.planNick("x".repeat(33)).error);
	assert.equal(roles.planRoleUpsert({ exists: true, name: "Carrot" }).action, "update");
	assert.deepEqual(roles.firstPlaceDiff("old", "new"), { give: "new", take: "old" });
});

test("permission gates and the owner lock do not grant extra powers", () => {
	assert.equal(access.canModerate({ roleIds: ["s"], staffRoleIds: ["s"] }), true);
	assert.equal(access.canModerate({ roleIds: ["x"], staffRoleIds: ["s"] }), false);
	assert.equal(access.canEditSettings({ roleIds: ["d"], dashboardRoleIds: ["d"] }), true);
	assert.equal(access.canEditSettings({ manageGuild: true }), true);
	assert.equal(access.xpChangeAllowed({ lockOwnerOnly: true, owner: false }), false);
	assert.equal(access.xpChangeAllowed({ lockOwnerOnly: true, owner: true }), true);
	assert.equal(access.xpChangeAllowed({ lockOwnerOnly: false, owner: false }), true);
});

test("ban defaults, mute defaults, mod log styles, vanity, and reset", () => {
	const ban = defaults.resolveBanOptions({ banDefaultSeconds: 3600, banDeleteDays: 9 }, {});
	assert.equal(ban.seconds, 3600);
	assert.equal(ban.deleteDays, 7);
	assert.equal(ban.deleteMessageSeconds, 7 * 86400);
	assert.equal(ban.temporary, true);
	assert.equal(defaults.resolveMuteSeconds({ muteDefaultSeconds: 600 }, null), 600);
	assert.equal(defaults.resolveMuteSeconds({ muteDefaultSeconds: 600 }, 30), 30);
	assert.equal(typeof defaults.formatModLog("plain", { caseNumber: 3, type: "ban", target: "bunny", reason: "nibble" }), "string");
	assert.equal(defaults.formatModLog("embed", { caseNumber: 3, type: "ban", target: "bunny", reason: "nibble" }).title.includes("3"), true);
	assert.equal(defaults.normalizeSlug("carrot-patch").slug, "carrot-patch");
	assert.ok(defaults.normalizeSlug("no").error);
	const page = defaults.renderBurrowPage({ guildName: "<b>Hop</b>", slug: "carrot-patch", rows: [{ name: "a<b>", userId: "1", level: 2, xp: "10" }] });
	assert.equal(page.includes("<b>"), false);
	assert.match(page, /carrot-patch/);
	assert.equal(defaults.resetPatch(true).clearMember, false);
	assert.equal(defaults.resetPatch(false).clearVoice, true);
});

test("message builder, say flags, and later edits", () => {
	const parsed = builder.parseBuilderSpec("title: Welcome\ndescription: Grab a carrot\ndisplay: v2\nbutton: Hop|https://example.com\nfield: Nose|twitchy");
	assert.equal(parsed.spec.display, "v2");
	assert.equal(parsed.spec.buttons[0].url, "https://example.com");
	assert.equal(parsed.spec.fields[0].name, "Nose");
	assert.ok(builder.parseBuilderSpec("button: nope").error);
	const say = builder.parseSayArgs(["--embed", "--vote", "carrots", "for", "all"]);
	assert.equal(say.embed, true);
	assert.equal(say.vote, true);
	assert.equal(say.text, "carrots for all");
	assert.equal(builder.planEdit({ authorId: "bot", botId: "bot", embedCount: 1 }, "new words").embed, true);
	assert.ok(builder.planEdit({ authorId: "human", botId: "bot", embedCount: 0 }, "hi").error);
	const link = builder.parseMessageLink("https://discord.com/channels/1/2/3");
	assert.equal(link.messageId, "3");
});

test("Komi's thank-you is rare, wholesome, and never a ping", () => {
	assert.equal(easter.maybeKomiNote(() => 0.5), "");
	const note = easter.maybeKomiNote(() => 0);
	assert.match(note, /Komi/);
	assert.equal(note.includes("<@"), false);
	assert.equal(note.toLowerCase().includes("love you"), false);
	const quiet = easter.sprinkle("hello", () => 0.9);
	assert.equal(quiet, "hello");
	const sprinkled = easter.sprinkle("hello", () => 0);
	assert.match(sprinkled, /Komi/);
});

test("level card svg escapes names and mentions the hop", () => {
	const svg = levelCardSvg({ name: "<Hop>", level: 3, current: 1, needed: 4 });
	assert.equal(svg.includes("<Hop>"), false);
	assert.match(svg, /level 3/);
	assert.match(svg, /#F4A7C3/i);
});

test("levelmod commands load, stay off slash, and do not steal names", () => {
	const reload = require("../startup-lib/reloadTextcommands");
	const client = {};
	const result = reload(client);
	const unexpected = result.failed.filter((file) => !/botowner\.js$|reloadtextcommands\.js$/.test(file));
	assert.deepEqual(unexpected, []);
	const root = client.textCommands.get("levelmod");
	assert.ok(root);
	assert.equal(root.slash, false);
	assert.equal(client.textAliases.get("burrowxp"), "levelmod");
	for (const name of [
		"reactionxp", "curve", "maxlevel", "xpsource", "wordxp", "effort", "voteboost", "voicescale",
		"xptoggle", "weekboard", "monthboard", "highlight", "reactboard", "vanity", "firstplace",
		"leavereset", "setlevel", "setprogress", "resetxp", "xplock", "lvltags", "lvlimage", "lvltest",
		"lvlembed", "voiceboard", "boostmode", "forceban", "unwarn", "clearwarns", "caseedit",
		"mutelist", "punishlist", "caseproof", "purgefilter", "bandefault", "mutedefault", "hopmute",
		"modlogstyle", "togglensfw", "giverole", "takerole", "rolemake", "rolecolor", "massrole",
		"nickset", "modroles", "dashroles", "rrtype", "colorpalette", "msgbuild", "msgedit", "bunnysay",
	]) {
		assert.equal(root.subcommands[name]?.parent, "levelmod", name);
	}
	const generated = require("../startup-lib/autoGenerateSlashData")(client);
	assert.equal(generated.names.includes("levelmod"), false);
	assert.equal(generated.names.includes("burrowxp"), false);
});
