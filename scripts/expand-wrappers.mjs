/** Expand buildCommand / defineCommand wrappers into plain Cassie module.exports. */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const PERMS = `[
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	]`;

const UTILITY_CATEGORY = `{
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	}`;

function expandEcon() {
	const dir = path.join(root, "commands/text/econ");
	let n = 0;
	for (const file of fs.readdirSync(dir)) {
		if (!file.endsWith(".js")) continue;
		const p = path.join(dir, file);
		const src = fs.readFileSync(p, "utf8");
		if (!src.includes("buildCommand")) continue;
		const id = src.match(/commandId:\s*"([^"]+)"/)[1];
		const name = src.match(/name:\s*"([^"]+)"/)[1];
		const aliases = src.match(/aliases:\s*(\[[^\]]*\])/)?.[1] || "[]";
		const description = src.match(/description:\s*"([^"]*)"/)?.[1] || "";
		const usage = src.match(/usage:\s*"([^"]*)"/)?.[1];
		const images = /images:\s*true/.test(src);
		const history = /history:\s*true/.test(src);
		const botPerms = src.match(/botPermissions:\s*(\[[^\]]*\])/)?.[1];

		const defLines = [
			`commandId: "${id}"`,
			`name: "${name}"`,
			`aliases: ${aliases}`,
			`description: "${description}"`,
		];
		if (usage) defLines.push(`usage: "${usage}"`);
		if (images) defLines.push("images: true");
		if (history) defLines.push("history: true");
		if (botPerms) defLines.push(`botPermissions: ${botPerms}`);

		let opts = "";
		if (images) opts = ", { images: true }";
		if (history) opts = ", { history: true }";
		const out = `const { PermissionsBitField } = require("discord.js");
const { ${name} } = require("../../../lib/econ/logic");
const { finish } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "${id}",
	name: "${name}",
	aliases: ${aliases},
	description: "${description}",
${usage ? `\tusage: "${usage}",\n` : ""}\tslash: false,
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},
	requiredBotPermissions: ${botPerms || PERMS},

	async execute(message, args) {
		return finish(message, "${name}", args, (ctx) => ${name}(ctx.world, ctx)${opts});
	},
};
`;
		fs.writeFileSync(p, out);
		n++;
	}
	console.log(`econ: ${n}`);
}

function expandUtility() {
	const dir = path.join(root, "commands/text/utility");
	let n = 0;
	for (const file of fs.readdirSync(dir)) {
		if (!file.endsWith(".js")) continue;
		const p = path.join(dir, file);
		const src = fs.readFileSync(p, "utf8");
		if (!src.includes("defineCommand(")) continue;

		const runImport = [...src.matchAll(/const\s*\{\s*([^}]+)\s*\}\s*=\s*require\("([^"]+)"\)/g)];
		let runName = null;
		let runPath = null;
		for (const m of runImport) {
			const names = m[1].split(",").map((s) => s.trim());
			const rp = m[2];
			if (rp.includes("runText") || rp.includes("runRoom") || rp.includes("/run")) {
				// pick the run* binding used in defineCommand
				const used = src.match(/run:\s*(\w+)/)?.[1];
				runName = used || names.find((x) => x.startsWith("run"));
				runPath = rp;
				break;
			}
		}
		if (!runName || !runPath) {
			console.warn("skip", file);
			continue;
		}

		const id = src.match(/commandId:\s*"([^"]+)"/)[1];
		const name = src.match(/name:\s*"([^"]+)"/)[1];
		const aliases = src.match(/aliases:\s*(\[[^\]]*\])/)?.[1] || "[]";
		const description = src.match(/description:\s*"([^"]*)"/)?.[1] || "";
		const dmFalse = /dm:\s*false/.test(src);
		const komiEgg = /komiEgg:\s*true/.test(src);
		const userPerms = src.match(/userPerms:\s*(\[[^\]]*\])/)?.[1];
		const botOwner = /botOwner:\s*true/.test(src);

		const imports = [
			`const { PermissionsBitField } = require("discord.js");`,
			`const { buildMessage, buildPanel } = require("../../../lib/v2Reply");`,
			`const { languageFor } = require("../../../lib/utility/language");`,
			`const { t } = require("../../../lib/utility/i18n");`,
			`const { ACCENT, ERROR } = require("../../../lib/utility/theme");`,
			`const { ${runName} } = require("${runPath}");`,
		];
		if (komiEgg) imports.push(`const { withKomiCarrot } = require("../../../lib/utility/komiCarrot");`);

		const egg = komiEgg
			? `const text = withKomiCarrot(result.text, message.author?.id);`
			: `const text = result.text;`;

		const out = `${imports.join("\n")}

module.exports = {
	commandId: "${id}",
	name: "${name}",
	aliases: ${aliases},
	description: "${description}",
	slash: false,
	dmUse: ${dmFalse ? "false" : "true"},
	category: ${UTILITY_CATEGORY},
	requiredBotPermissions: ${PERMS},${userPerms ? `\n\trequiredUserPermissions: ${userPerms},` : ""}${botOwner ? `\n\tpermissions: ["botOwner"],` : ""}

	async execute(message, args) {
		const lang = await languageFor(message);
		const tr = (key, vars) => t(lang, key, vars);
		const result = await ${runName}(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		${egg}
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
`;
		fs.writeFileSync(p, out);
		n++;
	}
	console.log(`utility: ${n}`);
}

expandEcon();
expandUtility();

// Fun: inline CATEGORY/PERMS instead of present imports where easy
const funFiles = [
	"choose.js", "fortune.js", "banana.js", "catfact.js", "dogfact.js", "critter.js",
	"funclub.js", "golem.js", "guessnumber.js", "hangman.js", "imgfx.js", "lovetree.js",
	"meme.js", "burrowmail.js", "lovemail.js",
];
let funN = 0;
for (const file of funFiles) {
	const p = path.join(root, "commands/text", file);
	if (!fs.existsSync(p)) continue;
	let src = fs.readFileSync(p, "utf8");
	if (!src.includes('require("../../lib/fun/present")')) continue;
	src = src.replace(
		/const \{([^}]+)\} = require\("\.\.\/\.\.\/lib\/fun\/present"\);\n/,
		(m, names) => {
			const need = names.split(",").map((s) => s.trim());
			const lines = [];
			if (need.includes("CATEGORY")) {
				lines.push(`const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};`);
			}
			if (need.includes("PERMS") || need.includes("FILE_PERMS")) {
				lines.push(`const { PermissionsBitField } = require("discord.js");`);
				if (need.includes("PERMS")) {
					lines.push(`const PERMS = [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.EmbedLinks];`);
				}
				if (need.includes("FILE_PERMS")) {
					lines.push(`const FILE_PERMS = [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.EmbedLinks, PermissionsBitField.Flags.AttachFiles];`);
				}
			}
			const keep = need.filter((n) => !["CATEGORY", "PERMS", "FILE_PERMS"].includes(n));
			if (keep.length) lines.push(`const { ${keep.join(", ")} } = require("../../lib/fun/present");`);
			return lines.join("\n") + "\n";
		},
	);
	fs.writeFileSync(p, src);
	funN++;
}
console.log(`fun inlined: ${funN}`);
