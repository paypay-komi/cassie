const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, formatResult, MathError } = require("../lib/utility/math");
const { convertUnits, parseUnitQuery } = require("../lib/utility/units");
const { parseHex, rgbToHex, randomColor } = require("../lib/utility/color");
const { generatePassword } = require("../lib/utility/password");
const { encodeBase64, decodeBase64 } = require("../lib/utility/base64");
const { parseCustomEmoji } = require("../lib/utility/emoji");
const { matchMentionPrefix } = require("../lib/utility/mentionPrefix");
const { normalizeRegion, hashPassword, verifyPassword, joinDecision, voteNeeded, tallyVote, chargeDecision } = require("../lib/utility/voiceGate");
const { convertAmount, fallbackQuote, formatMoney } = require("../lib/utility/currency");
const { t, normalizeLanguage } = require("../lib/utility/i18n");
const { shouldShowKomiCarrot, withKomiCarrot, ART } = require("../lib/utility/komiCarrot");
const { classifyLink, parseForex, parseTranslateArgs, minecraftName, mapWiki, mapLangSearch } = require("../lib/utility/parse");
const { summarizeBody, auditRequest } = require("../lib/utility/audit");

test("calculator only accepts maths", () => {
	assert.equal(evaluate("(2+3)*4"), 20);
	assert.equal(evaluate("sqrt(9)+1"), 4);
	assert.equal(formatResult(evaluate("1/2")), "0.5");
	assert.throws(() => evaluate("process.exit()"), MathError);
	assert.throws(() => evaluate("1/0"), MathError);
});

test("unit converter covers the eight families", () => {
	assert.equal(parseUnitQuery("5 km to mi").text, "3.1069");
	assert.equal(convertUnits(1, "kg", "g").value, 1000);
	assert.equal(convertUnits(32, "f", "c").text, "0");
	assert.equal(convertUnits(0, "c", "k").text, "273.15");
	assert.equal(convertUnits(1, "l", "ml").value, 1000);
	assert.equal(convertUnits(1, "h", "min").value, 60);
	assert.equal(convertUnits(1, "kib", "b").value, 1024);
	assert.equal(convertUnits(1, "m2", "cm2").value, 10000);
	assert.equal(convertUnits(1, "km", "kg"), null);
	assert.equal(parseUnitQuery("nope"), null);
});

test("colours, passwords, base64, and emoji", () => {
	assert.equal(parseHex("#abc").hex, "#AABBCC");
	assert.equal(rgbToHex(255, 183, 197).hex, "#FFB7C5");
	assert.equal(rgbToHex(256, 0, 0), null);
	assert.equal(randomColor(() => 0).hex, "#000000");
	const password = generatePassword({ length: 12, symbols: true });
	assert.equal(password.length, 12);
	assert.match(password, /[a-z]/);
	assert.match(password, /[A-Z]/);
	assert.match(password, /[0-9]/);
	assert.throws(() => generatePassword({ length: 3 }));
	assert.equal(decodeBase64(encodeBase64("hop 🥕")).text, "hop 🥕");
	assert.equal(decodeBase64("!!!!").ok, false);
	const emoji = parseCustomEmoji("<a:carrot:123456789012345678>");
	assert.equal(emoji.animated, true);
	assert.match(emoji.url, /123456789012345678\.gif/);
	assert.equal(parseCustomEmoji("🐰"), null);
});

test("mention prefix and language codes", () => {
	assert.equal(matchMentionPrefix("<@123> translate hi", { botId: "123", mentionOn: true }), "<@123> ");
	assert.equal(matchMentionPrefix("<@!123> translate hi", { botId: "123" }).startsWith("<@!123>"), true);
	assert.equal(matchMentionPrefix("Cassie, translate hi", { names: ["Cassie"], nameOn: true }).toLowerCase().startsWith("cassie"), true);
	assert.equal(matchMentionPrefix("Cassie", { names: ["Cassie"], nameOn: true }), null);
	assert.equal(matchMentionPrefix("hello", { names: ["Cassie"], botId: "1" }), null);
	assert.equal(normalizeLanguage("pt-br"), "pt-BR");
	assert.equal(normalizeLanguage("nope"), null);
	assert.match(t("es", "mathUsage"), /calculator/);
	assert.match(t("ru", "needGuild"), /🐰/);
	assert.equal(t("zz", "saved"), t("en", "saved"));
});

test("voice gates, votes, and coin charge", () => {
	assert.equal(normalizeRegion("us east"), "us-east");
	assert.equal(normalizeRegion("mars"), null);
	const stored = hashPassword("carrot");
	assert.equal(verifyPassword("carrot", stored), true);
	assert.equal(verifyPassword("nope", stored), false);
	assert.equal(joinDecision({ userId: "a", passwordSet: true, allowUserIds: [] }), "deny");
	assert.equal(joinDecision({ userId: "a", passwordSet: true, allowUserIds: ["a"] }), "allow");
	assert.equal(joinDecision({ userId: "a", denyUserIds: ["a"], isStaff: true }), "allow");
	assert.equal(joinDecision({ userId: "b", allowUserIds: ["a"] }), "deny");
	assert.equal(voteNeeded(4), 3);
	assert.equal(tallyVote({ yes: ["a", "b"], no: [], eligible: 4, needed: 3 }), "open");
	assert.equal(tallyVote({ yes: ["a", "b", "c"], no: [], eligible: 4, needed: 3 }), "passed");
	assert.equal(tallyVote({ yes: ["a"], no: ["b", "c"], eligible: 3, needed: 2 }), "failed");
	assert.equal(chargeDecision({ balance: 10, cost: 25, enabled: true }).reason, "short");
	assert.equal(chargeDecision({ balance: 30, cost: 25, enabled: true }).charged, 25);
	assert.equal(chargeDecision({ balance: 30, cost: 25, enabled: false }).reason, "off");
});

test("currency, links, and search parsers", () => {
	const quote = fallbackQuote();
	assert.equal(formatMoney(convertAmount(10, "USD", "USD", quote)), "10");
	assert.ok(convertAmount(1, "USD", "EUR", quote) > 0);
	assert.equal(convertAmount(1, "ABC", "USD", quote), null);
	assert.deepEqual(parseForex("10 usd to eur"), { amount: 10, from: "USD", to: "EUR" });
	assert.equal(parseTranslateArgs(["es", "hola"], "en").to, "es");
	assert.equal(minecraftName("Steve_1"), "Steve_1");
	assert.equal(minecraftName("no"), null);
	assert.equal(classifyLink("https://www.reddit.com/r/bunnies/comments/abc").platform, "reddit");
	assert.equal(classifyLink("https://youtu.be/abc").platform, "youtube");
	assert.equal(classifyLink("https://instagram.com/cassie").platform, "instagram");
	assert.equal(classifyLink("not a url"), null);
	assert.equal(mapWiki(["q", ["Bunny"], ["a rabbit"], ["https://en.wikipedia.org/wiki/Bunny"]])[0].title, "Bunny");
	assert.equal(mapLangSearch({ data: { webPages: { value: [{ name: "A", url: "https://ex", snippet: "s" }] } } }).length, 1);
});

test("audit redacts secrets and ignores reads", () => {
	assert.match(summarizeBody({ prefix: "c.", password: "nope", token: "abc" }), /password=\[hidden\]/);
	assert.doesNotMatch(summarizeBody({ password: "hunter2" }), /hunter2/);
	assert.equal(auditRequest({ method: "GET", path: "/api/data/utility-audit", session: { user: { id: "1" } } }), null);
	const entry = auditRequest({
		method: "POST",
		path: "/api/data/guild-settings-update",
		session: { user: { id: "9" } },
		body: { guildId: "5", prefix: "!" },
		query: {},
	});
	assert.equal(entry.userId, "9");
	assert.equal(entry.guildId, "5");
	assert.match(entry.action, /POST/);
});

test("komi carrot is rare, harmless, and never a ping", () => {
	assert.equal(shouldShowKomiCarrot("1", () => 0.5), false);
	assert.equal(shouldShowKomiCarrot("1", () => 0.02), true);
	assert.equal(shouldShowKomiCarrot("1", () => 0.03), false);
	assert.equal(shouldShowKomiCarrot("1", () => 0), true);
	const shown = withKomiCarrot("hello", "1", () => 0);
	assert.match(shown, /Komi/);
	assert.equal(shown.includes("<@"), false);
	assert.match(ART, /carrot/);
	assert.equal(withKomiCarrot("hello", "1", () => 0.9), "hello");
});

test("utility commands load, stay off slash, and do not collide", () => {
	const reloadTextCommands = require("../startup-lib/reloadTextcommands");
	const client = {};
	const result = reloadTextCommands(client);
	const unexpected = result.failed.filter((file) => !/botowner\.js$|reloadtextcommands\.js$/.test(file));
	assert.deepEqual(unexpected, [], unexpected.join("\n"));
	const names = [
		"calculator", "unitconvert", "forex", "translate", "hopmedia", "websearch", "imgsearch",
		"ytsearch", "reddsearch", "wikisearch", "burrowweather", "hoplyrics", "ghprofile", "kickchannel",
		"mcskin", "mcrender", "swatch", "rgbhex", "randswatch", "hoppick", "genpass", "b64enc", "b64dec",
		"jumbo", "userbanner", "servericon", "serverbanner", "serversplash", "emojilist", "roleladder",
		"rolemembers", "channelcard", "peekinvite", "hopinvite", "hopsupport", "hopchangelog", "carrotmail",
		"bunnyreport", "burrowpals", "hoplegal", "hopdocs", "bunnylang", "bunnyprefix", "bunnyprofile",
		"burrowlog", "waitingroom", "vcpass", "vcregion", "votekick", "carrotvc",
	];
	for (const name of names) {
		const cmd = client.textCommands.get(name);
		assert.ok(cmd, `missing ${name}`);
		assert.equal(cmd.slash, false, name);
	}
	const ours = new Set(names);
	for (const name of names) {
		for (const alias of client.textCommands.get(name).aliases || []) {
			assert.equal(client.textCommands.has(alias), false, `alias shadows command ${alias}`);
			for (const other of client.textCommands.values()) {
				if (ours.has(other.name) && other.name !== name) {
					assert.equal((other.aliases || []).includes(alias), false, `alias clash ${alias}`);
				}
				if (!ours.has(other.name)) {
					assert.equal((other.aliases || []).includes(alias), false, `alias taken ${alias}`);
					assert.notEqual(other.name, alias);
				}
			}
		}
	}
	const generated = require("../startup-lib/autoGenerateSlashData")(client);
	assert.equal(generated.names.includes("calculator"), false);
	assert.ok(generated.count <= 100);
});
