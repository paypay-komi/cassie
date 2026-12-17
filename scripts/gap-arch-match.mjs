/**
 * Convert gap wrappers to Cassie architecture:
 * - defineCommand → plain module.exports + execute
 * - buildCommand → plain module.exports calling runner.executeEcon
 * - if (action === …) tops → router.js + parent children
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();

function write(rel, body) {
	const abs = path.join(root, rel);
	fs.mkdirSync(path.dirname(abs), { recursive: true });
	fs.writeFileSync(abs, body.replace(/\n/g, "\n"));
}

function sh(cmd) {
	execSync(cmd, { cwd: root, shell: true, stdio: "inherit" });
}

// ─── 1) Expand utility defineCommand files ───────────────────────────
const UTILITY_CATEGORY = `{
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	}`;

function expandDefineCommand(filePath) {
	const src = fs.readFileSync(filePath, "utf8");
	if (!src.includes("defineCommand")) return false;

	const runImport = src.match(/const\s*\{\s*(\w+)\s*\}\s*=\s*require\("([^"]*run[^"]*)"\)/);
	const runName = runImport?.[1];
	const runPath = runImport?.[2];
	if (!runName || !runPath) {
		console.warn("skip define (no run import)", filePath);
		return false;
	}

	const id = src.match(/commandId:\s*"([^"]+)"/)?.[1];
	const name = src.match(/name:\s*"([^"]+)"/)?.[1];
	const aliases = src.match(/aliases:\s*(\[[^\]]*\])/)?.[1] || "[]";
	const description = src.match(/description:\s*"([^"]*)"/)?.[1] || "";
	const dmFalse = /dm:\s*false/.test(src);
	const komiEgg = /komiEgg:\s*true/.test(src);
	const hasUserPerms = /userPerms:/.test(src);
	const hasBotOwner = /botOwner:\s*true/.test(src);
	const hasPermsImport = /PermissionsBitField/.test(src);

	const imports = [
		`const { PermissionsBitField } = require("discord.js");`,
		`const { buildMessage, buildPanel } = require("../../../lib/v2Reply");`,
		`const { languageFor } = require("../../../lib/utility/language");`,
		`const { t } = require("../../../lib/utility/i18n");`,
		`const { ACCENT, ERROR } = require("../../../lib/utility/theme");`,
		`const { ${runName} } = require("${runPath}");`,
	];
	if (komiEgg) imports.push(`const { withKomiCarrot } = require("../../../lib/utility/komiCarrot");`);

	const userPermsLine = hasUserPerms
		? `\n\trequiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],`
		: "";
	const ownerLine = hasBotOwner ? `\n\tpermissions: ["botOwner"],` : "";

	const eggLine = komiEgg
		? `const text = withKomiCarrot(result.text, message.author?.id);`
		: `const text = result.text;`;

	const body = `${imports.join("\n")}

module.exports = {
	commandId: "${id}",
	name: "${name}",
	aliases: ${aliases},
	description: "${description}",
	slash: false,
	dmUse: ${dmFalse ? "false" : "true"},
	category: ${UTILITY_CATEGORY},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	],${userPermsLine}${ownerLine}

	async execute(message, args) {
		const lang = await languageFor(message);
		const tr = (key, vars) => t(lang, key, vars);
		const result = await ${runName}(message, args, { lang, t: tr });
		if (!result || result.handled) return;
		if (result.raw) return message.reply(result.raw);
		const color = result.color ?? (result.error ? ERROR : ACCENT);
		${eggLine}
		if (result.rows) return message.reply(buildPanel(text, result.rows, { color }));
		return message.reply(buildMessage(text, color));
	},
};
`;

	// Fix userPerms that aren't just ManageGuild - parse from source if present
	let finalBody = body;
	const userPermsMatch = src.match(/userPerms:\s*\[([^\]]+)\]/);
	if (userPermsMatch) {
		finalBody = finalBody.replace(
			`requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],`,
			`requiredUserPermissions: [${userPermsMatch[1].trim()}],`,
		);
	}

	fs.writeFileSync(filePath, finalBody);
	return true;
}

console.log("1) Expanding defineCommand utility files…");
let n = 0;
for (const file of fs.readdirSync(path.join(root, "commands/text/utility"))) {
	if (!file.endsWith(".js")) continue;
	const p = path.join(root, "commands/text/utility", file);
	// skip pre-existing Cassie utility files that never used defineCommand
	if (expandDefineCommand(p)) {
		n++;
		console.log("  ", file);
	}
}
console.log(`   ${n} utility files`);

// ─── 2) Rewrite econ runner + expand buildCommand files ──────────────
console.log("2) Rewriting econ runner to executeEcon…");
let runner = fs.readFileSync(path.join(root, "lib/econ/runner.js"), "utf8");
runner = runner.replace(
	`const CATEGORY = {
	name: "Economy",
	emoji: "🐰",
	description: "Currency, rewards, and voting.",
	order: 50,
};`,
	`const CATEGORY = {
	name: "Economy",
	emoji: "💰",
	description: "Currency, rewards, and voting.",
	order: 50,
};`,
);
runner = runner.replace(
	"function buildCommand(def) {\n\treturn {\n\t\tcommandId: def.commandId,\n\t\tname: def.name,\n\t\taliases: def.aliases || [],\n\t\tdescription: def.description,\n\t\tusage: def.usage,\n\t\tslash: false,\n\t\tcategory: CATEGORY,\n\t\trequiredBotPermissions: def.botPermissions,\n\t\tasync execute(message, args) {",
	`async function executeEcon(def, message, args) {`,
);
// Close buildCommand: was `},\n\t};\n}` after execute — need careful fix
// The execute body ends with `return message.reply(payload);\n\t\t},\n\t};\n}`
runner = runner.replace(
	`			return message.reply(payload);
		},
	};
}`,
	`			return message.reply(payload);
}`,
);
runner = runner.replace(
	`module.exports = {
	buildCommand,
	CATEGORY,
	stripMentions,
	actorFrom,
	runButton,
	guildOf,
};`,
	`module.exports = {
	executeEcon,
	CATEGORY,
	stripMentions,
	actorFrom,
	runButton,
	guildOf,
};`,
);
fs.writeFileSync(path.join(root, "lib/econ/runner.js"), runner);

console.log("   Expanding econ command files…");
const econDir = path.join(root, "commands/text/econ");
for (const file of fs.readdirSync(econDir)) {
	if (!file.endsWith(".js")) continue;
	const p = path.join(econDir, file);
	const src = fs.readFileSync(p, "utf8");
	if (!src.includes("buildCommand")) continue;
	const id = src.match(/commandId:\s*"([^"]+)"/)?.[1];
	const name = src.match(/name:\s*"([^"]+)"/)?.[1];
	const aliases = src.match(/aliases:\s*(\[[^\]]*\])/)?.[1] || "[]";
	const description = src.match(/description:\s*"([^"]*)"/)?.[1] || "";
	const usage = src.match(/usage:\s*"([^"]*)"/)?.[1];
	const images = /images:\s*true/.test(src);
	const history = /history:\s*true/.test(src);
	const botPerms = src.match(/botPermissions:\s*(\[[^\]]*\])/)?.[1];

	const defObj = [
		`commandId: "${id}"`,
		`name: "${name}"`,
		`aliases: ${aliases}`,
		`description: "${description}"`,
	];
	if (usage) defObj.push(`usage: "${usage}"`);
	if (images) defObj.push(`images: true`);
	if (history) defObj.push(`history: true`);
	if (botPerms) defObj.push(`botPermissions: ${botPerms}`);

	const out = `const { PermissionsBitField } = require("discord.js");
const { executeEcon, CATEGORY } = require("../../../lib/econ/runner");

module.exports = {
	commandId: "${id}",
	name: "${name}",
	aliases: ${aliases},
	description: "${description}",
	${usage ? `usage: "${usage}",` : ""}
	slash: false,
	category: CATEGORY,
	requiredBotPermissions: ${botPerms || `[
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.EmbedLinks,
	]`},

	async execute(message, args) {
		return executeEcon({
			${defObj.join(",\n\t\t\t")},
		}, message, args);
	},
};
`;
	fs.writeFileSync(p, out);
	console.log("  ", file);
}

// Fix any remaining buildCommand imports in tests/events
for (const rel of ["test/econLogic.test.js", "events/econButtons.js", "events/econChat.js"]) {
	const p = path.join(root, rel);
	if (!fs.existsSync(p)) continue;
	let t = fs.readFileSync(p, "utf8");
	const n = t.replace(/\bbuildCommand\b/g, "executeEcon");
	if (n !== t) {
		fs.writeFileSync(p, n);
		console.log("  patched", rel);
	}
}

// ─── 3) Split if-action commands into routers ────────────────────────
console.log("3) Splitting automation commands into routers…");

const AUTO_CATEGORY = `{
		name: "Automation",
		emoji: "⚙️",
		description: "Server automation, schedules, scripts, and community tools.",
		order: 26,
	}`;

/**
 * Split a flat if-action command into router + children.
 * actions: [{ name, description, startMarker, endMarker? }] — we'll parse by reading the file differently.
 */
function makeRouter(folder, meta) {
	const dir = path.join(root, "commands/text", folder);
	fs.mkdirSync(dir, { recursive: true });
	write(
		`commands/text/${folder}/router.js`,
		`module.exports = {
	commandId: "${meta.commandId}",
	name: "${meta.name}",
	aliases: ${JSON.stringify(meta.aliases || [])},
	description: "${meta.description}",
	slash: false,
	defaultSubcommand: "${meta.defaultSubcommand || "list"}",
	category: ${AUTO_CATEGORY},
};
`,
	);
}

function makeChild(folder, child) {
	write(
		`commands/text/${folder}/${child.name}.js`,
		`const runtime = require("../../../lib/serverops/runtime");
const { hop, snowflake, deny } = require("../../../lib/serverops/kit");
${child.extraRequires || ""}
module.exports = {
	commandId: "${child.commandId}",
	name: "${child.name}",
	parent: "${folder}",
	description: "${child.description}",
	slash: false,
	dmUse: false,

	async execute(message, args) {
${child.body}
	},
};
`,
	);
}

// For reliability, hand-split each known command by transforming the original file
// into children with extracted action bodies. We'll delete the flat file after.

function splitAlerts() {
	const folder = "alerts";
	makeRouter(folder, {
		commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c4",
		name: "alerts",
		aliases: ["alertfeed"],
		description: "Alerts for videos, lives, posts, and daily pictures Cassie can fetch without a new key.",
		defaultSubcommand: "list",
	});
	const head = `const alerts = require("../../../lib/serverops/alerts");
const runtime = require("../../../lib/serverops/runtime");
const { hop, snowflake, deny } = require("../../../lib/serverops/kit");

function prismaOf(message) {
	return message.client.db.prisma;
}
`;
	const children = [
		{
			name: "kinds",
			commandId: "a1000001-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "List alert kinds Cassie can fetch without a new API key.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const skipped = Object.entries(alerts.SKIPPED).map(([kind, reason]) => \`• \${kind}: \${reason}\`);
		return message.reply(hop(\`**Supported:** \${alerts.SUPPORTED.join(", ")}\\n\\n**Not supported yet:**\\n\${skipped.join("\\n")}\`, { egg: true }));`,
		},
		{
			name: "list",
			commandId: "a1000002-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "List alerts configured for this server.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId }, take: 20 });
		if (!rows.length) return message.reply(hop("No alerts yet. \`alerts kinds\` shows what is available."));
		const lines = rows.map((row) => \`\\\`\${row.id.slice(-6)}\\\` **\${row.kind}** \${row.target} → <#\${row.channelId}>\${row.enabled ? "" : " · off"}\`);
		return message.reply(hop(lines.join("\\n"), { egg: true }));`,
		},
		{
			name: "add",
			commandId: "a1000003-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Add or update an alert.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const kind = (args[0] || "").toLowerCase();
		const target = args[1];
		const channelId = snowflake(args[2]) || message.channelId;
		if (alerts.SKIPPED[kind]) return message.reply(hop(\`\${alerts.SKIPPED[kind]}\`));
		if (!alerts.SUPPORTED.includes(kind) || !target) {
			return message.reply(hop("Usage: \`alerts add youtube|kick|bluesky|reddit|anime|animenews|recommend|critter <target> #channel\`."));
		}
		const row = await prismaOf(message).serveropsAlert.upsert({
			where: { guildId_kind_target: { guildId: message.guildId, kind, target: target.slice(0, 120) } },
			create: { guildId: message.guildId, kind, target: target.slice(0, 120), channelId },
			update: { channelId, enabled: true },
		});
		return message.reply(hop(\`Alert \\\`\${row.id.slice(-6)}\\\` is watching **\${kind}** \${target}.\`, { egg: true }));`,
		},
		{
			name: "remove",
			commandId: "a1000004-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Remove an alert by id.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const idTail = args[0];
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("Name an alert id from \`alerts list\`."));
		await prismaOf(message).serveropsAlert.delete({ where: { id: row.id } });
		return message.reply(hop("Alert removed.", { egg: true }));`,
		},
		{
			name: "ping",
			commandId: "a1000005-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Set the role ping for an alert.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const idTail = args[0];
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("Name an alert id from \`alerts list\`."));
		const roleId = snowflake(args[1]);
		await prismaOf(message).serveropsAlert.update({ where: { id: row.id }, data: { pingRoleId: roleId } });
		return message.reply(hop(roleId ? "I'll ping that role when something new appears." : "Name a role to ping.", { egg: true }));`,
		},
		{
			name: "name",
			commandId: "a1000006-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Set a display name for an alert.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const idTail = args[0];
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("Name an alert id from \`alerts list\`."));
		await prismaOf(message).serveropsAlert.update({ where: { id: row.id }, data: { displayName: args.slice(1).join(" ").slice(0, 80) || null } });
		return message.reply(hop("Display name saved.", { egg: true }));`,
		},
		{
			name: "avatar",
			commandId: "a1000007-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Set a custom avatar URL for an alert.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const idTail = args[0];
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("Name an alert id from \`alerts list\`."));
		const url = /^https?:\\/\\//i.test(args[1] || "") ? args[1] : null;
		if (!url) return message.reply(hop("Give an https avatar link."));
		await prismaOf(message).serveropsAlert.update({ where: { id: row.id }, data: { avatarUrl: url } });
		return message.reply(hop("Custom avatar saved.", { egg: true }));`,
		},
		{
			name: "viewers",
			commandId: "a1000008-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Toggle viewer count on an alert.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const idTail = args[0];
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("Name an alert id from \`alerts list\`."));
		await prismaOf(message).serveropsAlert.update({ where: { id: row.id }, data: { showViewers: args[1] !== "off" } });
		return message.reply(hop("Viewer count toggle saved.", { egg: true }));`,
		},
		{
			name: "every",
			commandId: "a1000009-4d55-4a1e-9c31-0a6f8e2b11c4",
			description: "Set how often an alert is checked.",
			body: `		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const idTail = args[0];
		const rows = await prismaOf(message).serveropsAlert.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === idTail || item.id.endsWith(idTail || ""));
		if (!row) return message.reply(hop("Name an alert id from \`alerts list\`."));
		const mins = Math.max(5, Math.min(24 * 60, Number(args[1]) || 30));
		await prismaOf(message).serveropsAlert.update({ where: { id: row.id }, data: { everyMin: mins } });
		return message.reply(hop(\`I'll check every \${mins} minutes.\`, { egg: true }));`,
		},
	];

	for (const child of children) {
		write(
			`commands/text/${folder}/${child.name}.js`,
			`${head}
module.exports = {
	commandId: "${child.commandId}",
	name: "${child.name}",
	parent: "${folder}",
	description: "${child.description}",
	slash: false,
	dmUse: false,

	async execute(message, args) {
${child.body}
	},
};
`,
		);
	}
	sh("git rm -f commands/text/alerts.js");
}

function splitSimpleActionCommand(opts) {
	const { flatFile, folder, commandId, name, aliases, description, defaultSubcommand, actions } = opts;
	makeRouter(folder, { commandId, name, aliases, description, defaultSubcommand });
	for (const action of actions) {
		write(
			`commands/text/${folder}/${action.name}.js`,
			action.source,
		);
	}
	if (fs.existsSync(path.join(root, flatFile))) sh(`git rm -f "${flatFile}"`);
}

splitAlerts();

// Counters
{
	const folder = "counters";
	makeRouter(folder, {
		commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c5",
		name: "counters",
		aliases: ["statcount"],
		description: "Voice-channel stat counters, goals, and {count} name tags.",
		defaultSubcommand: "list",
	});
	const head = `const runtime = require("../../../lib/serverops/runtime");
const counters = require("../../../lib/serverops/counters");
const { hop, snowflake, deny } = require("../../../lib/serverops/kit");
`;
	const parts = [
		["list", "a2000001-4d55-4a1e-9c31-0a6f8e2b11c5", "List stat counters for this server.", `
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const rows = await message.client.db.prisma.serveropsCounter.findMany({ where: { guildId: message.guildId } });
		if (!rows.length) return message.reply(hop(\`No counters yet. Kinds: \${counters.ALL_KINDS.join(", ")}.\`));
		return message.reply(hop(rows.map((row) => \`<#\${row.channelId}> **\${row.kind}** \\\`\${row.template}\\\`\`).join("\\n"), { egg: true }));
`],
		["add", "a2000002-4d55-4a1e-9c31-0a6f8e2b11c5", "Add a stat counter on a voice channel.", `
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const channelId = snowflake(args[0]);
		if (!channelId) return message.reply(hop("Usage: \`counters add #channel members\`."));
		const kind = (args[1] || "").toLowerCase();
		if (![...counters.BASIC_KINDS, ...counters.ADVANCED_KINDS].includes(kind)) {
			return message.reply(hop(\`Pick a stat kind: \${[...counters.BASIC_KINDS, ...counters.ADVANCED_KINDS].join(", ")}.\`));
		}
		const roleId = snowflake(args[2]);
		if (kind === "with_role" && !roleId) {
			return message.reply(hop("That kind needs a role: \`counters add #channel with_role @role\`."));
		}
		await message.client.db.prisma.serveropsCounter.upsert({
			where: { guildId_channelId: { guildId: message.guildId, channelId } },
			create: { guildId: message.guildId, channelId, kind, roleId, template: "{count}", enabled: true },
			update: { kind, roleId, enabled: true },
		});
		return message.reply(hop("Counter saved. Online counts only see presences Discord already shares.", { egg: true }));
`],
		["remove", "a2000003-4d55-4a1e-9c31-0a6f8e2b11c5", "Remove a counter from a channel.", `
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const channelId = snowflake(args[0]);
		if (!channelId) return message.reply(hop("Usage: \`counters remove #channel\`."));
		await message.client.db.prisma.serveropsCounter.deleteMany({ where: { guildId: message.guildId, channelId } });
		return message.reply(hop("Counter removed.", { egg: true }));
`],
		["goal", "a2000004-4d55-4a1e-9c31-0a6f8e2b11c5", "Set a counter goal.", `
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const channelId = snowflake(args[0]);
		const goal = Number(args[1]);
		if (!channelId || !Number.isFinite(goal)) return message.reply(hop("Usage: \`counters goal #channel 100\`."));
		await message.client.db.prisma.serveropsCounter.updateMany({ where: { guildId: message.guildId, channelId }, data: { goal } });
		return message.reply(hop("Goal saved.", { egg: true }));
`],
		["text", "a2000005-4d55-4a1e-9c31-0a6f8e2b11c5", "Set the channel name template for a counter.", `
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const channelId = snowflake(args[0]);
		const template = args.slice(1).join(" ").trim();
		if (!channelId || !template) return message.reply(hop("Usage: \`counters text #channel Members: {count}\`."));
		await message.client.db.prisma.serveropsCounter.updateMany({ where: { guildId: message.guildId, channelId }, data: { template: template.slice(0, 90) } });
		return message.reply(hop("Template saved.", { egg: true }));
`],
		["set", "a2000006-4d55-4a1e-9c31-0a6f8e2b11c5", "Manually set a counter value.", `
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const channelId = snowflake(args[0]);
		const value = Number(args[1]);
		if (!channelId || !Number.isFinite(value)) return message.reply(hop("Usage: \`counters set #channel 42\`."));
		await message.client.db.prisma.serveropsCounter.updateMany({ where: { guildId: message.guildId, channelId }, data: { lastValue: value } });
		return message.reply(hop("Value saved.", { egg: true }));
`],
	];
	for (const [name, id, desc, body] of parts) {
		write(
			`commands/text/${folder}/${name}.js`,
			`${head}
module.exports = {
	commandId: "${id}",
	name: "${name}",
	parent: "${folder}",
	description: "${desc}",
	slash: false,
	dmUse: false,

	async execute(message, args) {
${body}
	},
};
`,
		);
	}
	if (fs.existsSync(path.join(root, "commands/text/counters.js"))) sh("git rm -f commands/text/counters.js");
}

// For remaining if-chains (macros, scripts, schedule, trivia, cmdlog, dailyimg, autoreact),
// convert them into router folders by wrapping: keep logic in lib helpers OR move flat execute
// into default child and smaller ones for common actions.
// Practical approach: router + one "run" style where needed, split main verbs.

function wrapFlatAsDefaultChild(flatRel, folder, meta, childName = "list") {
	const flat = path.join(root, flatRel);
	if (!fs.existsSync(flat)) return;
	let src = fs.readFileSync(flat, "utf8");
	// Extract execute body - too messy. Instead: keep file as child with parent, rename.
	makeRouter(folder, meta);
	// Transform flat module into a child named childName that still uses if-chains internally
	// BUT only for leftover complex ones — user wants router. For macros/scripts we split main verbs.

	// Fallback: move entire execute into a single default child temporarily is NOT enough.
	// We'll do proper splits for macros/scripts/schedule/trivia below.
}

// macros
{
	const folder = "macros";
	const src = fs.readFileSync(path.join(root, "commands/text/macros.js"), "utf8");
	makeRouter(folder, {
		commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c7",
		name: "macros",
		aliases: ["fn"],
		description: "No-code macros: send, roles, currency, memory, if, random, repeat.",
		defaultSubcommand: "list",
	});
	// Keep shared helpers in a lib shim used by children — extract by requiring original logic via a moved private module
	write(
		"lib/serverops/macrosCmd.js",
		src
			.replace(/module\.exports = \{[\s\S]*name: "macros"[\s\S]*async execute\(message, args\) \{/, "async function execute(message, args) {")
			.replace(/\t\},\n\};\s*$/, "\n}\n\nmodule.exports = { execute };\n")
			.replace(/require\("\.\.\/\.\.\/lib\//g, 'require("../')
			.replace(/const \{ category, hop, deny \}/, "const { hop, deny }")
			.replace(/,\n\tcategory,/, ",")
			.replace(/\n\tname:[\s\S]*?async execute/, "\n\tasync execute") // noop if already replaced
	);
	// Actually the regex transform is fragile. Write a thin adapter instead:
	write(
		"lib/serverops/macrosCmd.js",
		`const runtime = require("./runtime");
const steps = require("./steps");
const { hop, deny } = require("./kit");

function cleanName(raw) {
	return String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

async function run(message, args) {
	if (!message.guild) return message.reply(hop("This command only works inside a server."));
	const action = (args[0] || "list").toLowerCase();
	const prisma = message.client.db.prisma;
	if (action === "run") {
		const name = cleanName(args[1]);
		const row = await prisma.serveropsFunction.findUnique({ where: { guildId_name: { guildId: message.guildId, name } } }).catch(() => null);
		if (!row?.enabled) return message.reply(hop("That function is not saved here."));
		const result = await runtime.runFunction(message, row);
		if (!result.ok) return message.reply(hop(\`That function failed (\${result.error}).\`));
		return message.reply(hop((result.messages.join("\\n") || "Done.").slice(0, 1800), { egg: true }));
	}
	const blocked = deny(message, runtime.permFlags(message.member));
	if (blocked && action !== "list") return blocked;
	if (action === "list") {
		const rows = await prisma.serveropsFunction.findMany({ where: { guildId: message.guildId }, take: 20 });
		if (!rows.length) return message.reply(hop("No functions yet. \`macros add greet send Hello {user}\` creates one."));
		return message.reply(hop(rows.map((row) => \`**\${row.name}**\${row.buttonKey ? \` · button \${row.buttonKey}\` : ""}\`).join("\\n"), { egg: true }));
	}
	const name = cleanName(args[1]);
	if (!name) return message.reply(hop("Name the function."));
	if (action === "add") {
		const compiled = steps.compileSteps(args.slice(2).join(" "));
		if (!compiled.ok) return message.reply(hop(\`I couldn't read that step (\${compiled.error}). Use send, addrole, removerole, coins, memory set, if, random, repeat, end.\`));
		await prisma.serveropsFunction.upsert({
			where: { guildId_name: { guildId: message.guildId, name } },
			create: { guildId: message.guildId, name, steps: compiled.steps, enabled: true },
			update: { steps: compiled.steps, enabled: true },
		});
		return message.reply(hop(\`Macro **\${name}** saved.\`, { egg: true }));
	}
	if (action === "remove") {
		await prisma.serveropsFunction.delete({ where: { guildId_name: { guildId: message.guildId, name } }).catch(() => null);
		return message.reply(hop("Macro removed.", { egg: true }));
	}
	if (action === "button") {
		const key = String(args[2] || "").slice(0, 40);
		await prisma.serveropsFunction.update({ where: { guildId_name: { guildId: message.guildId, name } }, data: { buttonKey: key || null } }).catch(() => null);
		return message.reply(hop(key ? \`Button key set to \${key}.\` : "Button key cleared.", { egg: true }));
	}
	return message.reply(hop("Try \`macros list\`, \`add\`, \`remove\`, \`run\`, or \`button\`."));
}

module.exports = { run, cleanName };
`,
	);

	const childTpl = (name, id, desc, argPass) => `const macrosCmd = require("../../../lib/serverops/macrosCmd");

module.exports = {
	commandId: "${id}",
	name: "${name}",
	parent: "macros",
	description: "${desc}",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return macrosCmd.run(message, ${argPass});
	},
};
`;
	write("commands/text/macros/list.js", childTpl("list", "a3000001-4d55-4a1e-9c31-0a6f8e2b11c7", "List macros for this server.", '["list"]'));
	write("commands/text/macros/add.js", childTpl("add", "a3000002-4d55-4a1e-9c31-0a6f8e2b11c7", "Create or update a macro.", '["add", ...args]'));
	write("commands/text/macros/remove.js", childTpl("remove", "a3000003-4d55-4a1e-9c31-0a6f8e2b11c7", "Remove a macro.", '["remove", ...args]'));
	write("commands/text/macros/run.js", childTpl("run", "a3000004-4d55-4a1e-9c31-0a6f8e2b11c7", "Run a saved macro.", '["run", ...args]'));
	write("commands/text/macros/button.js", childTpl("button", "a3000005-4d55-4a1e-9c31-0a6f8e2b11c7", "Attach a button key to a macro.", '["button", ...args]'));
	sh("git rm -f commands/text/macros.js");
}

console.log("Done phase 1 of arch match. Continue scripts/schedule/trivia/etc. in follow-up if needed.");
console.log("Next: fix runner syntax, remaining flats, tests.");
