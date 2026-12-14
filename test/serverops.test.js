const test = require("node:test");
const assert = require("node:assert/strict");
const filters = require("../lib/serverops/filters");
const logging = require("../lib/serverops/logging");
const welcome = require("../lib/serverops/welcome");
const alerts = require("../lib/serverops/alerts");
const counters = require("../lib/serverops/counters");
const script = require("../lib/serverops/script");
const steps = require("../lib/serverops/steps");
const automation = require("../lib/serverops/automation");
const community = require("../lib/serverops/community");
const cache = require("../lib/serverops/cache");
const copy = require("../lib/serverops/copy");

test("emoji spam counts custom and unicode emoji", () => {
	assert.equal(filters.countEmoji("hello"), 0);
	assert.equal(filters.countEmoji("<:hop:123> <a:binky:456> 🥕"), 3);
	assert.equal(filters.testEmojiSpam("🥕🥕🥕", { threshold: 3 }), true);
	assert.equal(filters.testEmojiSpam("🥕", { threshold: 6 }), false);
});

test("emoji burst trips only after repeated heavy messages", () => {
	const first = filters.pushEmojiBurst(null, "🥕🥕🥕", { threshold: 2, window: 8 }, 1000);
	assert.equal(first.triggered, false);
	const second = filters.pushEmojiBurst(first.entry, "🥕🥕🥕", { threshold: 2, window: 8 }, 2000);
	assert.equal(second.triggered, true);
});

test("profanity preset hits blocked words and leaves ordinary words alone", () => {
	assert.equal(filters.testProfanity("what a lovely burrow"), false);
	assert.equal(filters.testProfanity("classic assassin"), false);
	assert.equal(filters.testProfanity("this is shit"), true);
	assert.equal(filters.testProfanity("f*u*c*k"), true);
});

test("phishing filter flags lookalikes and leaves real discord alone", () => {
	assert.equal(filters.testPhishing("https://discord.com/channels/1").hit, false);
	assert.equal(filters.testPhishing("https://discord.gift/free").hit, true);
	assert.equal(filters.testPhishing("http://192.168.1.9/nitro").hit, true);
	assert.equal(filters.phishingReason("https://xn--discrod-123.com/a"), "punycode host");
});

test("invite allow-list keeps own server and blocks strangers", () => {
	const base = { enabled: true, allowOwn: true, alliedGuildIds: ["ally"], alliedCodes: ["okcode"] };
	assert.equal(filters.decideInvites({
		content: "https://discord.gg/mine",
		ownGuildId: "home",
		codeGuilds: { mine: "home" },
		config: base,
	}).blocked, false);
	assert.equal(filters.decideInvites({
		content: "discord.gg/okcode",
		ownGuildId: "home",
		codeGuilds: {},
		config: base,
	}).blocked, false);
	assert.equal(filters.decideInvites({
		content: "discord.gg/nope",
		channelId: "safe",
		ownGuildId: "home",
		codeGuilds: { nope: "other" },
		config: { ...base, channelAllow: ["safe"] },
	}).blocked, false);
	const blocked = filters.decideInvites({
		content: "discord.gg/nope",
		ownGuildId: "home",
		codeGuilds: { nope: "other" },
		config: base,
	});
	assert.equal(blocked.blocked, true);
});

test("repeat invite strikes time out on the limit and decay", () => {
	const first = filters.nextStrike(null, { timeoutStrikes: 2, timeoutSeconds: 90 }, 0);
	assert.equal(first.timeout, false);
	const second = filters.nextStrike({ strikes: 1, lastAt: new Date(0) }, { timeoutStrikes: 2, timeoutSeconds: 90, decayHours: 24 }, 1000);
	assert.equal(second.timeout, true);
	assert.equal(second.seconds, 90);
	const decayed = filters.nextStrike({ strikes: 5, lastAt: new Date(0) }, { timeoutStrikes: 3, decayHours: 1 }, 48 * 3600 * 1000);
	assert.equal(decayed.strikes, 1);
});

test("special channels accept only the asked media", () => {
	assert.equal(filters.checkSpecialChannel({ mode: "images" }, { attachments: [{ contentType: "image/png" }], stickers: 0 }).ok, true);
	assert.equal(filters.checkSpecialChannel({ mode: "images" }, { content: "hi", attachments: [], stickers: 0 }).ok, false);
	assert.equal(filters.checkSpecialChannel({ mode: "videos" }, { attachments: [{ name: "hop.mp4" }] }).ok, true);
	assert.equal(filters.checkSpecialChannel({ mode: "files" }, { attachments: [{ name: "note.txt" }] }).ok, true);
	assert.equal(filters.checkSpecialChannel({ mode: "stickers" }, { stickers: 1, attachments: [] }).ok, true);
	assert.equal(filters.checkSpecialChannel({ mode: "links" }, { content: "see https://example.com", attachments: [] }).ok, true);
	assert.equal(filters.checkSpecialChannel({ mode: "links" }, { content: "no link", attachments: [] }).ok, false);
});

test("managers are exempt from burrow filters", () => {
	assert.equal(filters.automodExempt({ manageGuild: true }), true);
	assert.equal(filters.automodExempt({}), false);
});

test("log ignore lists skip channels and roles", () => {
	const cfg = { channelId: "log", ignoreChannels: ["quiet"], ignoreRoles: ["hidden"] };
	assert.equal(logging.shouldLog(cfg, { kind: "member_join" }), true);
	assert.equal(logging.shouldLog(cfg, { kind: "member_join", channelId: "quiet" }), false);
	assert.equal(logging.shouldLog(cfg, { kind: "nickname", roleIds: ["hidden"] }), false);
	assert.equal(logging.shouldLog(cfg, { kind: "not_a_kind" }), false);
	assert.match(logging.formatLog("member_join", { userId: "1" }), /Hopped in/);
});

test("member, voice, audit, and guild diffs name the right logs", () => {
	const roles = logging.memberDiff(
		{ userId: "u", nick: "a", roles: ["1"], premiumSince: null, avatar: "old" },
		{ userId: "u", nick: "b", roles: ["1", "2"], premiumSince: "now", avatar: "new" },
	);
	assert.deepEqual(roles.map((event) => event.kind), ["nickname", "member_roles", "boost", "avatar"]);
	const voice = logging.voiceTransition(
		{ userId: "u", channelId: null, mute: false, stream: false },
		{ userId: "u", channelId: "v", mute: true, stream: true },
	);
	assert.ok(voice.some((event) => event.kind === "voice_join"));
	assert.ok(voice.some((event) => event.kind === "voice_mute"));
	assert.ok(voice.some((event) => event.kind === "voice_stream"));
	assert.equal(logging.classifyAudit(22).detail, "ban");
	assert.equal(logging.classifyAudit(24, []), null);
	assert.equal(logging.classifyAudit("MemberUpdate", [{ key: "communication_disabled_until", new: "soon" }]).detail, "timeout set");
	assert.equal(logging.guildSettingDiff({ name: "Old" }, { name: "New" }).kind, "guild_update");
});

test("welcome payload skips bots, rate-limits pings, and draws a card", () => {
	const skipped = welcome.welcomePayload({ channelId: "c", ignoreBots: true }, { bot: true });
	assert.equal(skipped.reason, "bot");
	const first = welcome.welcomePayload({
		channelId: "c",
		embed: { title: "Hi {username}", description: "Welcome {user}" },
		buttons: [{ label: "Rules", url: "https://example.com" }, { label: "nope", url: "javascript:alert(1)" }],
		reactions: ["🥕"],
		pingRoleIds: ["9"],
		pingCooldownSec: 60,
	}, { user: "<@1>", username: "Pip", guild: "Warren", count: 3 }, { now: 0 });
	assert.equal(first.embed.title, "Hi Pip");
	assert.equal(first.buttons.length, 1);
	assert.equal(first.pinged, true);
	assert.equal(welcome.pingAllowed(new Date(0).toISOString(), 1000, 60), false);
	const svg = welcome.buildWelcomeSvg({ username: "Pip <&>", guild: "Warren", text: "hop" });
	assert.match(svg, /Pip &lt;&amp;&gt;/);
	assert.match(svg, /\(='.'=\)/);
});

test("alert parsers and fresh-item window", () => {
	const videos = alerts.parseYoutubeRss(`<feed><entry><yt:videoId>abc</yt:videoId><title>Hop</title><link href="https://www.youtube.com/shorts/abc"/></entry></feed>`);
	assert.equal(videos[0].kind, "short");
	const live = alerts.parseKick({ slug: "cassie", livestream: { id: 5, session_title: "live", viewer_count: 12 } });
	assert.equal(live[0].viewers, 12);
	assert.equal(alerts.parseKick({}).length, 0);
	const posts = alerts.parseReddit({ data: { children: [{ data: { id: "t", title: "hi", permalink: "/r/a/comments/t" } }] } });
	assert.match(posts[0].url, /reddit.com/);
	const sky = alerts.parseBluesky({ feed: [{ post: { uri: "at://did/app.bsky.feed.post/xyz", record: { text: "hop" }, author: { handle: "cassie.bsky.social" } } }] });
	assert.equal(sky[0].id, "xyz");
	const news = alerts.parseNewsRss("<rss><item><guid>1</guid><title>News</title><link>https://example.com</link></item></rss>");
	assert.equal(news[0].title, "News");
	const airing = alerts.parseAiring({ data: { Media: { id: 9, title: { english: "Hop" }, nextAiringEpisode: { episode: 2 } } } });
	assert.equal(airing[0].id, "9:2");
	const fresh = alerts.freshItems([{ id: "b" }, { id: "a" }], "a");
	assert.deepEqual(fresh.fresh.map((item) => item.id), ["b"]);
	assert.equal(alerts.freshItems([{ id: "a" }], null).fresh.length, 1);
	const pick = alerts.dailyPick(new Date("2026-12-14T00:00:00Z"));
	assert.equal(pick.id, "2026-11-14");
	assert.equal(alerts.critterUrl("cat").url.includes("thecatapi"), true);
	assert.equal(alerts.SKIPPED.twitch.includes("client id"), true);
	assert.equal(alerts.alertDue({ everyMin: 30, checkedAt: new Date() }, Date.now()), false);
	const rendered = alerts.renderAlert({ kind: "kick", displayName: "Cassie", showViewers: true, pingRoleId: "1" }, live[0]);
	assert.match(rendered.text, /12 watching/);
});

test("counters fill tags and advance goals", () => {
	assert.equal(counters.statValue("bots", { bots: 4 }), 4);
	assert.equal(counters.statValue("with_role", { withRole: { r: 2 } }, "r"), 2);
	assert.equal(counters.statValue("without_role", { members: 10, withRole: { r: 3 } }, "r"), 7);
	assert.deepEqual(counters.advanceGoal(120, [100, 250]), { goal: 250, done: false });
	assert.equal(counters.advanceGoal(300, [100, 250]).done, true);
	assert.equal(counters.formatCounter("hop {count}/{goal}", { count: 3, goal: 10 }), "hop 3/10");
	const name = counters.counterName({ kind: "goal", milestones: [10, 20], template: "{count}/{goal}", source: "members" }, { members: 12 });
	assert.equal(name, "12/20");
});

test("scripts do math, conditionals, picks, gates, and cooldowns", () => {
	assert.equal(script.evalMath("(2+3)*4").value, 20);
	assert.equal(script.evalMath("1/0").ok, false);
	assert.equal(script.evalMath("process.exit").ok, false);
	const ran = script.runScript("say Hello {user}\nif role 9\nsay secret\nelse\nsay plain\nend\nmath 2+2\npick carrot | hay", {
		username: "Pip",
		roleIds: [],
		random: () => 0,
	});
	assert.equal(ran.ok, true);
	assert.deepEqual(ran.messages.map((item) => item.text).filter(Boolean), ["Hello Pip", "plain", "🥕 4", "carrot"]);
	const gated = script.gateRequirements({ denyUsers: ["u"], nsfw: true }, { userId: "u", nsfw: true });
	assert.equal(gated.ok, false);
	const nsfw = script.gateRequirements({ nsfw: true }, { userId: "u", nsfw: false });
	assert.match(nsfw.reason, /NSFW/);
	assert.equal(script.cooldownReady(new Date(0), 30, 1000).ok, false);
	const effects = script.parseEffects("--addrole <@&123> --purge 50 --delete --react 🥕");
	assert.equal(effects.purge, 20);
	assert.equal(effects.deleteTrigger, true);
	assert.deepEqual(effects.addRoles, ["123"]);
});

test("function steps send, branch, remember, and repeat", () => {
	const compiled = steps.compileSteps("send Hi {user} ;; if role 1 ;; send yes ;; else ;; send no ;; end ;; memory set carrot 2 ;; repeat 2 ;; send hop ;; end");
	assert.equal(compiled.ok, true);
	const ran = steps.runSteps(compiled.steps, { username: "Pip", roleIds: ["1"], random: () => 0 });
	assert.deepEqual(ran.messages, ["Hi Pip", "yes", "hop", "hop"]);
	assert.equal(ran.memory.carrot, "2");
	assert.equal(steps.compileSteps("if role 1 ;; send x").ok, false);
});

test("wildcard replies, schedules, and role tags", () => {
	const matched = automation.matchReply("hello {*}", "hello burrow");
	assert.equal(matched.ok, true);
	assert.equal(automation.fillCaptures("Hi {1}", matched.captures), "Hi burrow");
	assert.equal(automation.matchReply("hello {*}", "nope").ok, false);
	assert.equal(automation.replyAllowed({ enabled: true, channelIds: ["c"], roleIds: [] }, { channelId: "c", roleIds: [] }), true);
	assert.equal(automation.replyAllowed({ enabled: true, denyRoleIds: ["r"] }, { roleIds: ["r"] }), false);
	assert.equal(automation.reactAllowed({ trigger: "carrot" }, { content: "a carrot please" }), true);
	assert.equal(automation.parseChannelList(["<#1>", "<#2>"]).ok, false);
	const many = automation.parseChannelList(Array.from({ length: 11 }, (_, i) => `1000000000000000${String(i).padStart(2, "0")}`));
	assert.equal(many.ok, false);
	const next = automation.nextRun({ intervalMin: 15, from: new Date("2026-12-14T00:00:00Z") });
	assert.equal(next.toISOString(), "2026-12-14T00:15:00.000Z");
	const week = automation.nextRun({ weekdays: [1], hour: 9, minute: 0, from: new Date("2026-12-14T10:00:00Z") });
	assert.equal(week.getUTCDay(), 1);
	const tag = automation.tagAction({ mode: "toggle", roleId: "r", gateRoleId: "g" }, false, ["g"]);
	assert.equal(tag.op, "add");
	assert.equal(automation.tagAction({ mode: "toggle", gateRoleId: "g" }, false, []).ok, false);
});

test("prefix-free only rewrites messages that already name a command", () => {
	cache.setPrefixFree("g", ["c"]);
	const known = { guildId: "g", channelId: "c", content: "help me", author: {}, client: { textCommands: new Map([["help", {}]]), textAliases: new Map() } };
	assert.equal(cache.maybePrefix(known), true);
	assert.equal(known.content, "c.help me");
	const chat = { guildId: "g", channelId: "c", content: "just chatting", author: {}, client: { textCommands: new Map(), textAliases: new Map() } };
	assert.equal(cache.maybePrefix(chat), false);
	assert.equal(chat.content, "just chatting");
});

test("birthday lists, afk ignore, reviews, and blocks", () => {
	assert.equal(community.birthdayAllowed({ userId: "u", roleIds: [], rules: null }), true);
	assert.equal(community.birthdayAllowed({ userId: "u", roleIds: ["r"], rules: { denyRoleIds: ["r"] } }), false);
	assert.equal(community.birthdayAllowed({ userId: "u", roleIds: [], rules: { allowUserIds: ["other"] } }), false);
	assert.equal(community.configAllowed({}), false);
	assert.equal(community.reviewAllowed({ manageMessages: true }), true);
	const decision = community.decideReview({ flags: {}, response: "because" }, "approve");
	assert.equal(decision.ok, false);
	const ok = community.decideReview({ flags: { manageMessages: true }, response: "nice idea" }, "approve");
	assert.equal(ok.status, "approved");
	assert.equal(community.decideReview({ flags: { manageMessages: true }, response: "" }, "deny").ok, false);
	assert.equal(community.filterAfk([{ userId: "a" }], { memberIds: ["a"], ignoredChannels: ["c"], channelId: "c" }).length, 0);
	assert.equal(community.confessionBlocked([{ userId: "author", blockedId: "mean" }], "author", "mean"), true);
	const preset = community.parsePreset("Daily!", 3600, "ready", "daily");
	assert.equal(preset.name, "daily");
});

test("giveaway weights, page, and trivia board", () => {
	const pool = community.expandEntries(["a", "b"], { a: ["vip"] }, [{ roleId: "vip", extra: 2 }]);
	assert.equal(pool.filter((id) => id === "a").length, 3);
	assert.deepEqual(community.drawWinners(pool, 1, () => 0), ["a"]);
	const html = community.publicPage({ prize: "<script>", host: "h", entries: 2, winners: ["<id>"] });
	assert.equal(html.includes("<script>"), false);
	assert.match(html, /&lt;script&gt;/);
	const question = community.triviaQuestion("flags", 0);
	assert.equal(community.gradeTrivia(question, 0).correct, true);
	assert.equal(community.gradeTrivia(question, 1).correct, false);
	const board = community.triviaBoard([{ userId: "b", score: 1 }, { userId: "a", score: 3 }]);
	assert.equal(board[0].userId, "a");
	assert.match(community.formatNekos(["first_hop"]), /First Hop/);
	const plan = community.birthdayRolePlan({
		todayIds: ["a", "b"],
		holders: ["b", "c"],
		rules: { birthdayRoleId: "r", denyUserIds: ["b"] },
		userRoles: {},
	});
	assert.deepEqual(plan.add, ["a"]);
	assert.deepEqual(plan.remove.sort(), ["b", "c"]);
});

test("komi carrot is a rare line and not a permission", () => {
	assert.equal(copy.komiCarrot(0).includes("Komi"), true);
	assert.equal(copy.komiCarrot(0.9), "");
	assert.equal(copy.KOMI_CARROT.includes("@"), false);
});

test("role log events use the discord.js guild role names", () => {
	const { Events } = require("discord.js");
	for (const [file, key] of [
		["serveropsRoleCreate.js", "GuildRoleCreate"],
		["serveropsRoleDelete.js", "GuildRoleDelete"],
		["serveropsRoleUpdate.js", "GuildRoleUpdate"],
	]) {
		const event = require(`../events/${file}`);
		assert.equal(event.name, Events[key]);
		assert.equal(typeof event.execute, "function");
	}
});
