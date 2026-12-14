/**
 * Restyle + de-dupe CassDahBunni gap-integration against paypay-komi/cassie.
 * - Rename ugly bunny/hop/so* command names to Cassie-style names
 * - Move gaputility → utility
 * - Delete gap commands that duplicate existing Cassie features
 * Does NOT rewrite Prisma model/table names (migrations stay valid).
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();

/** Gap commands that duplicate features Cassie already ships. */
const DELETE_DUPES = [
	"commands/text/soafk.js", // afk/
	"commands/text/soconfess.js", // confess.js
	"commands/text/sogive.js", // giveaway/
	"commands/text/sosuggest.js", // suggest.js
	"commands/text/sotag.js", // tag.js
	"commands/text/sogreet.js", // dashboard welcome + welcome events
	"commands/text/soremind.js", // reminders/
	"commands/text/soreply.js", // autoreply.js
	"commands/text/sofilter.js", // automod
	"commands/text/sobday.js", // birthday/
	"routes/burrow-giveaway.js", // parallel giveaway page
];

/** File moves: [from, to] */
const MOVES = [
	["commands/text/gaputility/bunnylang.js", "commands/text/utility/language.js"],
	["commands/text/gaputility/bunnyprefix.js", "commands/text/utility/mentionprefix.js"],
	["commands/text/gaputility/bunnyprofile.js", "commands/text/utility/botprofile.js"],
	["commands/text/gaputility/bunnyreport.js", "commands/text/utility/report.js"],
	["commands/text/gaputility/burrowlog.js", "commands/text/utility/auditlog.js"],
	["commands/text/gaputility/burrowpals.js", "commands/text/utility/partners.js"],
	["commands/text/gaputility/burrowweather.js", "commands/text/utility/weather.js"],
	["commands/text/gaputility/carrotmail.js", "commands/text/utility/feedback.js"],
	["commands/text/gaputility/carrotvc.js", "commands/text/utility/paidvc.js"],
	["commands/text/gaputility/hopchangelog.js", "commands/text/utility/changelog.js"],
	["commands/text/gaputility/hopdocs.js", "commands/text/utility/docs.js"],
	["commands/text/gaputility/hopinvite.js", "commands/text/utility/botinvite.js"],
	["commands/text/gaputility/hoplegal.js", "commands/text/utility/legal.js"],
	["commands/text/gaputility/hoplyrics.js", "commands/text/utility/lyrics.js"],
	["commands/text/gaputility/hopmedia.js", "commands/text/utility/media.js"],
	["commands/text/gaputility/hoppick.js", "commands/text/utility/pickmember.js"],
	["commands/text/gaputility/hopsupport.js", "commands/text/utility/support.js"],
	["commands/text/gaputility/b64dec.js", "commands/text/utility/b64dec.js"],
	["commands/text/gaputility/b64enc.js", "commands/text/utility/b64enc.js"],
	["commands/text/gaputility/calculator.js", "commands/text/utility/calculator.js"],
	["commands/text/gaputility/channelcard.js", "commands/text/utility/channelcard.js"],
	["commands/text/gaputility/emojilist.js", "commands/text/utility/emojilist.js"],
	["commands/text/gaputility/forex.js", "commands/text/utility/forex.js"],
	["commands/text/gaputility/genpass.js", "commands/text/utility/genpass.js"],
	["commands/text/gaputility/ghprofile.js", "commands/text/utility/ghprofile.js"],
	["commands/text/gaputility/imgsearch.js", "commands/text/utility/imgsearch.js"],
	["commands/text/gaputility/jumbo.js", "commands/text/utility/jumbo.js"],
	["commands/text/gaputility/kickchannel.js", "commands/text/utility/kickchannel.js"],
	["commands/text/gaputility/mcrender.js", "commands/text/utility/mcrender.js"],
	["commands/text/gaputility/mcskin.js", "commands/text/utility/mcskin.js"],
	["commands/text/gaputility/peekinvite.js", "commands/text/utility/peekinvite.js"],
	["commands/text/gaputility/randswatch.js", "commands/text/utility/randswatch.js"],
	["commands/text/gaputility/reddsearch.js", "commands/text/utility/reddsearch.js"],
	["commands/text/gaputility/rgbhex.js", "commands/text/utility/rgbhex.js"],
	["commands/text/gaputility/roleladder.js", "commands/text/utility/roleladder.js"],
	["commands/text/gaputility/rolemembers.js", "commands/text/utility/rolemembers.js"],
	["commands/text/gaputility/serverbanner.js", "commands/text/utility/serverbanner.js"],
	["commands/text/gaputility/servericon.js", "commands/text/utility/servericon.js"],
	["commands/text/gaputility/serversplash.js", "commands/text/utility/serversplash.js"],
	["commands/text/gaputility/swatch.js", "commands/text/utility/swatch.js"],
	["commands/text/gaputility/translate.js", "commands/text/utility/translate.js"],
	["commands/text/gaputility/unitconvert.js", "commands/text/utility/unitconvert.js"],
	["commands/text/gaputility/userbanner.js", "commands/text/utility/userbanner.js"],
	["commands/text/gaputility/vcpass.js", "commands/text/utility/vcpass.js"],
	["commands/text/gaputility/vcregion.js", "commands/text/utility/vcregion.js"],
	["commands/text/gaputility/votekick.js", "commands/text/utility/votekick.js"],
	["commands/text/gaputility/waitingroom.js", "commands/text/utility/waitingroom.js"],
	["commands/text/gaputility/websearch.js", "commands/text/utility/websearch.js"],
	["commands/text/gaputility/wikisearch.js", "commands/text/utility/wikisearch.js"],
	["commands/text/gaputility/ytsearch.js", "commands/text/utility/ytsearch.js"],

	["commands/text/soalert.js", "commands/text/alerts.js"],
	["commands/text/socount.js", "commands/text/counters.js"],
	["commands/text/sofn.js", "commands/text/macros.js"],
	["commands/text/solog.js", "commands/text/cmdlog.js"],
	["commands/text/soneko.js", "commands/text/dailyimg.js"],
	["commands/text/soreact.js", "commands/text/autoreact.js"],
	["commands/text/sosched.js", "commands/text/schedule.js"],
	["commands/text/soscript.js", "commands/text/scripts.js"],
	["commands/text/sotrivia.js", "commands/text/trivia.js"],

	["commands/text/burrowmail.js", "commands/text/lovemail.js"],
	["commands/text/rpbop.js", "commands/text/roleplay.js"],
	["commands/text/rpbrowse.js", "commands/text/animeshelf.js"],
	["commands/text/econ/bunnyrace.js", "commands/text/econ/animalrace.js"],
	["commands/text/econ/bunpersona.js", "commands/text/econ/aipersona.js"],
	["commands/text/econ/burrowboard.js", "commands/text/econ/econranks.js"],
	["commands/text/econ/burrowseason.js", "commands/text/econ/econseason.js"],
	["commands/text/econ/carrotlotto.js", "commands/text/econ/lottery.js"],
	["commands/text/econ/fluffshop.js", "commands/text/econ/premiumshop.js"],
	["commands/text/econ/hopgift.js", "commands/text/econ/gift.js"],
	["commands/text/econ/hopstyle.js", "commands/text/econ/aistyle.js"],
	["commands/text/econ/levelhop.js", "commands/text/econ/econlevel.js"],
	["commands/text/econ/pawdescribe.js", "commands/text/econ/describeimg.js"],
	["commands/text/econ/warren.js", "commands/text/econ/serverstash.js"],
	["commands/text/econ/weeklyhop.js", "commands/text/econ/weekly.js"],
	["commands/text/levelmod/bunnysay.js", "commands/text/levelmod/saymsg.js"],
	["commands/text/levelmod/hopmute.js", "commands/text/levelmod/softmute.js"],
	["views/dashboard/burrowlog.html", "views/dashboard/auditlog.html"],
	["views/dashboard/burrowlog.js", "views/dashboard/auditlog.js"],
	["routes/levelmodBurrow.js", "routes/levelmodDash.js"],
	["routes/api/levelmodBurrow.js", "routes/api/levelmodDash.js"],
];

/** Precise token renames for name:/aliases:/dispatch keys (longest first). */
const TOKEN_MAP = {
	bunnylang: "language",
	bunnyprefix: "mentionprefix",
	bunnyprofile: "botprofile",
	bunnyreport: "report",
	burrowlog: "auditlog",
	burrowpals: "partners",
	burrowweather: "weather",
	carrotmail: "feedback",
	carrotvc: "paidvc",
	hopchangelog: "changelog",
	hopdocs: "docs",
	hopinvite: "botinvite",
	hoplegal: "legal",
	hoplyrics: "lyrics",
	hopmedia: "media",
	hoppick: "pickmember",
	hopsupport: "support",
	soalert: "alerts",
	socount: "counters",
	sofn: "macros",
	solog: "cmdlog",
	soneko: "dailyimg",
	soreact: "autoreact",
	sosched: "schedule",
	soscript: "scripts",
	sotrivia: "trivia",
	burrowmail: "lovemail",
	rpbop: "roleplay",
	rpbrowse: "animeshelf",
	bunnyrace: "animalrace",
	bunpersona: "aipersona",
	burrowboard: "econranks",
	burrowseason: "econseason",
	carrotlotto: "lottery",
	fluffshop: "premiumshop",
	hopgift: "gift",
	hopstyle: "aistyle",
	levelhop: "econlevel",
	pawdescribe: "describeimg",
	warren: "serverstash",
	weeklyhop: "weekly",
	bunnysay: "saymsg",
	hopmute: "softmute",
	pawchoose: "pickoption",
	burrowxp: "xptools",
	bunnybop: "rp",
	burrowbrowse: "animesearch",
	pawalert: "alertfeed",
	pawcount: "statcount",
	pawfn: "fn",
	pawlog: "clog",
	pawneko: "nekoimg",
	pawreact: "areact",
	pawsched: "sched",
	pawscript: "cscript",
	pawtrivia: "qtrivia",
	hopdecode: "b64decode",
	hopencode: "b64encode",
	hoplang: "lang",
	hopprefix: "nameprefix",
	hopprofile: "guildbot",
	hopreport: "ureport",
	hopaudit: "dashaudit",
	hoppartners: "partnerlist",
	hopcast: "wx",
	hopmath: "calc",
	hopfeedback: "sendfeedback",
	hopchannel: "chinfo",
	hopemojis: "emojis",
	carrotfx: "currency",
	carrotpass: "makepass",
	hopgithub: "github",
	burrownews: "updates",
	burrowdocs: "cassiedocs",
	burrowinvite: "invitebot",
	burrowrules: "tos",
	levelmodBurrow: "levelmodDash",
};

function sh(cmd) {
	execSync(cmd, { stdio: "inherit", cwd: root, shell: true });
}

function gitRm(rel) {
	const abs = path.join(root, rel);
	if (!fs.existsSync(abs)) {
		console.warn("dupe already gone:", rel);
		return;
	}
	sh(`git rm -f "${rel}"`);
}

function gitMv(from, to) {
	const absFrom = path.join(root, from);
	const absTo = path.join(root, to);
	if (!fs.existsSync(absFrom)) {
		console.warn("skip missing", from);
		return;
	}
	fs.mkdirSync(path.dirname(absTo), { recursive: true });
	if (fs.existsSync(absTo)) {
		console.warn("target exists, skip", to);
		return;
	}
	sh(`git mv "${from}" "${to}"`);
}

function walk(dir, out = []) {
	if (!fs.existsSync(dir)) return out;
	for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, ent.name);
		if (ent.isDirectory()) {
			if (["node_modules", ".git", "generated"].includes(ent.name)) continue;
			walk(p, out);
		} else if (/\.(js|html|md|json)$/.test(ent.name)) {
			out.push(p);
		}
	}
	return out;
}

function replaceTokens(text, map) {
	const keys = Object.keys(map).sort((a, b) => b.length - a.length);
	let out = text;
	for (const key of keys) {
		const val = map[key];
		if (key === val) continue;
		const re = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
		out = out.replace(re, val);
	}
	return out;
}

console.log("1) Removing duplicate feature commands…");
for (const rel of DELETE_DUPES) gitRm(rel);

console.log("2) Moving/renaming files…");
for (const [from, to] of MOVES) gitMv(from, to);

const gapDir = path.join(root, "commands/text/gaputility");
if (fs.existsSync(gapDir)) {
	const left = fs.readdirSync(gapDir);
	if (left.length === 0) {
		fs.rmdirSync(gapDir);
		try {
			sh("git add -u commands/text/gaputility");
		} catch {
			/* ok */
		}
	} else {
		console.warn("gaputility still has:", left.join(", "));
	}
}

console.log("3) Token renames in source…");
const files = walk(root).filter((p) => !p.includes(`${path.sep}scripts${path.sep}gap-style-rename`));
let changed = 0;
for (const file of files) {
	let text = fs.readFileSync(file, "utf8");
	const original = text;
	text = replaceTokens(text, TOKEN_MAP);
	text = text.replace(/gaputility\//g, "utility/");
	text = text.replace(/commands\/text\/gaputility/g, "commands/text/utility");
	text = text.replace(/\/dashboard\/burrowlog/g, "/dashboard/auditlog");
	text = text.replace(/views\/dashboard\/burrowlog/g, "views/dashboard/auditlog");
	text = text.replace(/burrow-giveaway/g, "prize-giveaway");
	text = text.replace(/routes\/burrow-giveaway/g, "routes/prize-giveaway");
	if (text !== original) {
		fs.writeFileSync(file, text);
		changed++;
	}
}
console.log(`   updated ${changed} files`);

console.log("4) Softening key copy helpers…");
const kitPath = path.join(root, "lib/serverops/kit.js");
if (fs.existsSync(kitPath)) {
	fs.writeFileSync(
		kitPath,
		`const { buildMessage, buildMessageBlocks } = require("../v2Reply");
const { DEFAULT_ACCENT, komiCarrot } = require("./copy");
const community = require("./community");

const category = {
	name: "Automation",
	emoji: "⚙️",
	description: "Server automation, schedules, scripts, and community tools.",
	order: 26,
};

function reply(text, { egg = false, random = Math.random } = {}) {
	const extra = egg ? komiCarrot(random) : "";
	if (!extra) return buildMessage(text, DEFAULT_ACCENT);
	return buildMessageBlocks([text, extra], DEFAULT_ACCENT);
}

function snowflake(token) {
	return String(token || "").match(/\\d{17,20}/)?.[0] || null;
}

function deny(message, flags) {
	if (!message.guild) {
		return message.reply(reply("This command only works in a server."));
	}
	if (!community.configAllowed(flags)) {
		return message.reply(reply("You need Manage Server for that."));
	}
	return null;
}

// hop kept as alias so older call sites keep working during the restyle
module.exports = { category, hop: reply, reply, snowflake, deny, DEFAULT_ACCENT };
`,
	);
}

const copyPath = path.join(root, "lib/serverops/copy.js");
if (fs.existsSync(copyPath)) {
	fs.writeFileSync(
		copyPath,
		`// Accent for serverops replies. Reuses Cassie's rank-card pink.
const { DEFAULT_ACCENT } = require("../rankCard");

// Rare harmless easter egg. No permission checks, no mentions.
const KOMI_CARROT = [
	"🐰 (\\\\(\\\\",
	"   (-.-)  a quiet carrot for Komi",
	'   o_(")(")',
].join("\\n");

function komiCarrot(random = Math.random) {
	const roll = typeof random === "function" ? random() : Number(random);
	if (!Number.isFinite(roll) || roll >= 1 / 48) return "";
	return KOMI_CARROT;
}

module.exports = { DEFAULT_ACCENT, KOMI_CARROT, komiCarrot };
`,
	);
}

const presentPath = path.join(root, "lib/fun/present.js");
if (fs.existsSync(presentPath)) {
	let present = fs.readFileSync(presentPath, "utf8");
	present = present.replace(
		/card\.setFooter\(\{\s*text:\s*"thump thump · cassie"\s*\}\);/,
		'card.setFooter({ text: "Cassie" });',
	);
	present = present.replace(
		/if \(!message\.guildId\) return "[^"]*";/,
		'if (!message.guildId) return "This command only works in a server, not in DMs.";',
	);
	fs.writeFileSync(presentPath, present);
}

const choosePath = path.join(root, "commands/text/choose.js");
if (fs.existsSync(choosePath)) {
	fs.writeFileSync(
		choosePath,
		`const { CATEGORY, PERMS, say } = require("../../lib/fun/present");
const { parseChoices, choose } = require("../../lib/fun/text");

module.exports = {
	commandId: "338bac53-abfd-4c59-b073-6e0eb132ce6e",
	name: "choose",
	// pickoption alias; pickmember is the utility command that picks a member
	aliases: ["pickoption"],
	slash: false,
	description: "Pick randomly between options separated by | or or.",
	category: CATEGORY,
	usage: "{prefix}choose tea | coffee",
	examples: ["{prefix}choose nap or walk or snacks"],
	requiredBotPermissions: PERMS,
	execute(message, args) {
		const options = parseChoices(args.join(" "));
		if (options.length < 2) {
			return message.reply(say("I need at least two options. Try \`c.choose tea | coffee\`."));
		}
		const pick = choose(options, Math.random);
		return message.reply(say(\`I pick **\${pick}**.\`));
	},
};
`,
	);
}

const routerPath = path.join(root, "commands/text/levelmod/router.js");
if (fs.existsSync(routerPath)) {
	fs.writeFileSync(
		routerPath,
		`const { buildMessage } = require("../../../lib/v2Reply");
const { PINK, ERROR } = require("../../../lib/levelmod/theme");

const HELP = "## Level tools\\nPrefix \`c.levelmod <subcommand>\` · alias \`c.xptools\`\\n\\n**XP**\\nreactionxp, curve, maxlevel, xpsource, wordxp, effort, voteboost, voicescale, xptoggle, boostmode\\nweekboard, monthboard, reactboard, voiceboard, highlight, vanity, firstplace, leavereset\\nsetlevel, setprogress, resetxp, xplock, lvltags, lvlimage, lvlembed, lvltest\\n\\n**Mod**\\nforceban, unwarn, clearwarns, caseedit, mutelist, punishlist, caseproof, purgefilter\\nbandefault, mutedefault, softmute, modlogstyle, togglensfw\\n\\n**Roles**\\ngiverole, takerole, rolemake, rolecolor, massrole, nickset, modroles, dashroles, rrtype, colorpalette\\n\\n**Messages**\\nmsgbuild, msgedit, saymsg";

module.exports = {
	commandId: "090c0097-719a-4e19-aed5-ff5fa1b231f9",
	name: "levelmod",
	aliases: ["xptools"],
	slash: false,
	description: "Extra leveling tools, mod helpers, colour roles, and message builders.",
	dmUse: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 61,
	},
	async execute(message, args) {
		if (args.length) {
			return message.reply(buildMessage("Unknown subcommand \`" + args[0] + "\`. Try \`c.levelmod\` for the list.", ERROR));
		}
		return message.reply(buildMessage(HELP, PINK));
	},
};
`,
	);
}

// Soften anime category on roleplay/animeshelf if present
for (const rel of ["commands/text/roleplay.js", "commands/text/animeshelf.js", "commands/text/rpbop.js", "commands/text/rpbrowse.js"]) {
	const p = path.join(root, rel);
	if (!fs.existsSync(p)) continue;
	let t = fs.readFileSync(p, "utf8");
	t = t.replace(/name:\s*"Bunny Anime"/g, 'name: "Anime"');
	t = t.replace(/emoji:\s*"🐰"/g, 'emoji: "🌸"');
	t = t.replace(/Bunny-flavored roleplay hops and anime shelves\./g, "Roleplay actions and anime shelves.");
	t = t.replace(/Bunny roleplay hops:[^"]*/g, "Roleplay actions: bye, heal, smack, and more.");
	t = t.replace(/from the warren shelf\./g, ".");
	t = t.replace(/Random, popular, and trending anime or manga\./g, "Browse random, popular, and trending anime or manga.");
	fs.writeFileSync(p, t);
}

console.log("5) Disabling duplicate serverops hooks that fight existing automod/autoreply/welcome/giveaway…");
const runtimePath = path.join(root, "lib/serverops/runtime.js");
if (fs.existsSync(runtimePath)) {
	let rt = fs.readFileSync(runtimePath, "utf8");
	if (!rt.includes("/* gap-dedupe:")) {
		// Skip parallel automod-style filters — Cassie already has automod
		rt = rt.replace(
			`	if (!exempt) {
		try {
			const hit = await evaluateFilters(client, message, automod, roles);`,
			`	if (!exempt && false /* gap-dedupe: Cassie automod covers this */) {
		try {
			const hit = await evaluateFilters(client, message, automod, roles);`,
		);
		rt = rt.replace(
			"async function applyReplies(prisma, message, roles) {\n\tif (!prisma.serveropsReply?.findMany) return;",
			"async function applyReplies(prisma, message, roles) {\n\t/* gap-dedupe: Cassie already has autoreply */\n\treturn;\n\tif (!prisma.serveropsReply?.findMany) return;",
		);
		rt = rt.replace(
			'if (id.startsWith("serverops:gw:")) return enterGiveaway(interaction, id.slice("serverops:gw:".length));',
			'/* gap-dedupe: use c.giveaway */\n\t\tif (false && id.startsWith("serverops:gw:")) return enterGiveaway(interaction, id.slice("serverops:gw:".length));',
		);
		rt = rt.replace(
			'if (id.startsWith("serverops:sug:")) return reviewButton(interaction, "suggestion", id);\n\t\tif (id.startsWith("serverops:confess:")) return reviewButton(interaction, "confession", id);',
			'/* gap-dedupe: suggest/confess already exist */\n\t\tif (false && id.startsWith("serverops:sug:")) return reviewButton(interaction, "suggestion", id);\n\t\tif (false && id.startsWith("serverops:confess:")) return reviewButton(interaction, "confession", id);',
		);
	}
	fs.writeFileSync(runtimePath, rt);
}

// Skip parallel welcome/goodbye greetings (keep join/leave audit logging)
if (fs.existsSync(runtimePath)) {
	let rt = fs.readFileSync(runtimePath, "utf8");
	if (!rt.includes("gap-dedupe: skip greeting")) {
		rt = rt.replace(
			`	const config = bag(row, "welcome");
	const payload = await sendGreeting(member.guild, member, config, "welcome").catch(() => null);
	if (payload?.pinged) {
		await mergeConfig(client, member.guild.id, "welcome", (current) => ({ ...current, lastPingAt: new Date().toISOString() })).catch(() => {});
	}`,
			`	/* gap-dedupe: skip greeting — Cassie dashboard welcome already handles this */
	return;`,
		);
		rt = rt.replace(
			`	await sendGreeting(member.guild, member, bag(row, "goodbye"), "goodbye").catch(() => {});`,
			`	/* gap-dedupe: skip goodbye greeting */`,
		);
		fs.writeFileSync(runtimePath, rt);
	}
}

// Strip burrow-giveaway route registration if present
const webPath = path.join(root, "startuptasks/infrastructure/startWebServer.js");
if (fs.existsSync(webPath)) {
	let web = fs.readFileSync(webPath, "utf8");
	web = web.replace(/.*burrow-giveaway.*\n?/g, "");
	web = web.replace(/.*prize-giveaway.*\n?/g, "");
	fs.writeFileSync(webPath, web);
}

// Guild dashboard link burrowlog → auditlog
const guildHtml = path.join(root, "views/guild.html");
if (fs.existsSync(guildHtml)) {
	let g = fs.readFileSync(guildHtml, "utf8");
	g = g.replace(/burrowlog/g, "auditlog");
	g = g.replace(/>Burrow log</g, ">Audit log<");
	fs.writeFileSync(guildHtml, g);
}

// Update utility/serverops tests for renamed command names
const utilTest = path.join(root, "test/utilityGap.test.js");
if (fs.existsSync(utilTest)) {
	let t = fs.readFileSync(utilTest, "utf8");
	t = replaceTokens(t, TOKEN_MAP);
	t = t.replace(/gaputility/g, "utility");
	fs.writeFileSync(utilTest, t);
}
const funTest = path.join(root, "test/funGap.test.js");
if (fs.existsSync(funTest)) {
	let t = fs.readFileSync(funTest, "utf8");
	t = replaceTokens(t, TOKEN_MAP);
	fs.writeFileSync(funTest, t);
}
const econTest = path.join(root, "test/econLogic.test.js");
if (fs.existsSync(econTest)) {
	let t = fs.readFileSync(econTest, "utf8");
	t = replaceTokens(t, TOKEN_MAP);
	fs.writeFileSync(econTest, t);
}
const levelTest = path.join(root, "test/levelmod.test.js");
if (fs.existsSync(levelTest)) {
	let t = fs.readFileSync(levelTest, "utf8");
	t = replaceTokens(t, TOKEN_MAP);
	fs.writeFileSync(levelTest, t);
}
const rpTest = path.join(root, "test/rpanime.test.js");
if (fs.existsSync(rpTest)) {
	let t = fs.readFileSync(rpTest, "utf8");
	t = replaceTokens(t, TOKEN_MAP);
	fs.writeFileSync(rpTest, t);
}

console.log("Done.");
