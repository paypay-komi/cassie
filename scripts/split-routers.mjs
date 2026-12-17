/**
 * Turn flat if-action commands into Cassie router + parent children.
 * Children call a shared lib helper with the subcommand name prepended —
 * same idea as levels using lib/levels, but routing goes through the command tree.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const CAT = `{
		name: "Automation",
		emoji: "⚙️",
		description: "Server automation, schedules, scripts, and community tools.",
		order: 26,
	}`;

function write(rel, body) {
	const abs = path.join(root, rel);
	fs.mkdirSync(path.dirname(abs), { recursive: true });
	fs.writeFileSync(abs, body);
}

function rm(rel) {
	if (!fs.existsSync(path.join(root, rel))) return;
	execSync(`git rm -f "${rel}"`, { cwd: root, shell: true, stdio: "inherit" });
}

function router(folder, meta) {
	write(
		`commands/text/${folder}/router.js`,
		`module.exports = {
	commandId: "${meta.id}",
	name: "${meta.name}",
	aliases: ${JSON.stringify(meta.aliases || [])},
	description: "${meta.description}",
	slash: false,
	defaultSubcommand: "${meta.defaultSubcommand || "list"}",
	category: ${CAT},
};
`,
	);
}

function child(folder, meta) {
	write(
		`commands/text/${folder}/${meta.name}.js`,
		`const cmd = require("../../../lib/serverops/${folder}Cmd");

module.exports = {
	commandId: "${meta.id}",
	name: "${meta.name}",
	parent: "${folder}",
	description: "${meta.description}",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		return cmd.run(message, ["${meta.name}", ...args]);
	},
};
`,
	);
}

function moveFlatToLib(flatRel, libName) {
	const srcPath = path.join(root, flatRel);
	const src = fs.readFileSync(srcPath, "utf8");
	// Rewrite requires from commands/text depth to lib/serverops depth
	let out = src
		.replace(/require\("\.\.\/\.\.\/lib\/serverops\//g, 'require("./')
		.replace(/require\("\.\.\/\.\.\/lib\//g, 'require("../')
		.replace(/const \{ category, hop,/g, "const { hop,")
		.replace(/const \{ category, hop, snowflake, deny \}/g, "const { hop, snowflake, deny }")
		.replace(/const \{ category, hop, deny \}/g, "const { hop, deny }")
		.replace(/const \{ category, hop \}/g, "const { hop }");

	// Convert module.exports command object into run(message, args)
	out = out.replace(
		/module\.exports = \{[\s\S]*?async execute\(message, args\) \{/,
		"async function run(message, args) {",
	);
	// Drop trailing `},\n};` of the command object → close function + export
	out = out.replace(/\n\t\},\n\};\s*$/, "\n}\n\nmodule.exports = { run };\n");
	// Remove leftover command metadata lines if any survived (shouldn't)
	write(`lib/serverops/${libName}.js`, out);
}

const specs = [
	{
		flat: "commands/text/alerts.js",
		folder: "alerts",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c4",
		name: "alerts",
		aliases: ["alertfeed"],
		description: "Alerts for videos, lives, posts, and daily pictures.",
		children: [
			["list", "List configured alerts."],
			["kinds", "Show supported alert kinds."],
			["add", "Add or update an alert."],
			["remove", "Remove an alert."],
			["ping", "Set alert role ping."],
			["name", "Set alert display name."],
			["avatar", "Set alert avatar URL."],
			["viewers", "Toggle viewer counts."],
			["every", "Set check interval."],
		],
	},
	{
		flat: "commands/text/counters.js",
		folder: "counters",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c5",
		name: "counters",
		aliases: ["statcount"],
		description: "Voice-channel stat counters and name tags.",
		children: [
			["list", "List counters."],
			["add", "Add a counter."],
			["remove", "Remove a counter."],
			["goal", "Set a counter goal."],
			["text", "Set the name template."],
			["set", "Set the counter value."],
		],
	},
	{
		flat: "commands/text/macros.js",
		folder: "macros",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c7",
		name: "macros",
		aliases: ["fn"],
		description: "No-code macros for send, roles, memory, and more.",
		children: [
			["list", "List macros."],
			["add", "Create or update a macro."],
			["remove", "Remove a macro."],
			["run", "Run a macro."],
			["button", "Attach a button key."],
		],
	},
	{
		flat: "commands/text/scripts.js",
		folder: "scripts",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c6",
		name: "scripts",
		aliases: ["cscript"],
		description: "Scripted custom prefix commands.",
		children: [
			["list", "List scripts."],
			["add", "Create a script."],
			["remove", "Remove a script."],
			["run", "Run a script."],
			["req", "Set script requirements."],
			["effect", "Set script effects."],
			["cooldown", "Set script cooldown."],
			["nsfw", "Toggle NSFW flag."],
			["slash", "Slash sync note."],
		],
	},
	{
		flat: "commands/text/schedule.js",
		folder: "schedule",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c9",
		name: "schedule",
		aliases: ["sched"],
		description: "Post a message on a timer.",
		children: [
			["list", "List schedules."],
			["add", "Add a schedule."],
			["remove", "Remove a schedule."],
		],
	},
	{
		flat: "commands/text/trivia.js",
		folder: "trivia",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11d1",
		name: "trivia",
		aliases: ["qtrivia"],
		description: "Server trivia games and boards.",
		defaultSubcommand: "play",
		children: [
			["play", "Start a trivia round."],
			["categories", "List trivia categories."],
			["board", "Show the trivia board."],
		],
	},
	{
		flat: "commands/text/cmdlog.js",
		folder: "cmdlog",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c2",
		name: "cmdlog",
		aliases: ["clog"],
		description: "Server logs for joins, roles, voice, channels, and commands.",
		defaultSubcommand: "show",
		children: [
			["show", "Show log settings."],
			["kinds", "List log kinds."],
			["channel", "Set the log channel."],
			["on", "Enable a log kind."],
			["off", "Disable a log kind."],
			["ignore", "Ignore a channel or role."],
			["unignore", "Stop ignoring a channel or role."],
		],
	},
	{
		flat: "commands/text/autoreact.js",
		folder: "autoreact",
		id: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11ca",
		name: "autoreact",
		aliases: ["areact"],
		description: "Auto-react rules for messages.",
		children: [
			["list", "List auto-react rules."],
			["add", "Add an auto-react rule."],
			["remove", "Remove an auto-react rule."],
			["channel", "Limit an auto-react to channels."],
			["role", "Limit an auto-react to roles."],
		],
	},
];

// dailyimg is a single top-level command (optional list arg), not a subcommand suite — leave flat.

// Read each flat file to discover real action names from if (action === "...")
function discoverActions(src) {
	const found = new Set();
	for (const m of src.matchAll(/action === "([a-z0-9_]+)"/g)) found.add(m[1]);
	for (const m of src.matchAll(/action !== "([a-z0-9_]+)"/g)) found.add(m[1]);
	const def = src.match(/args\[0\] \|\| "([a-z0-9_]+)"/)?.[1];
	if (def) found.add(def);
	return [...found];
}

for (const spec of specs) {
	const flatPath = path.join(root, spec.flat);
	if (!fs.existsSync(flatPath)) {
		console.warn("missing", spec.flat);
		continue;
	}
	const src = fs.readFileSync(flatPath, "utf8");
	const discovered = discoverActions(src);
	console.log(spec.folder, "actions:", discovered.join(", ") || "(none)");

	moveFlatToLib(spec.flat, `${spec.folder}Cmd`);
	router(spec.folder, {
		id: spec.id,
		name: spec.name,
		aliases: spec.aliases,
		description: spec.description,
		defaultSubcommand: spec.defaultSubcommand || discovered[0] || "list",
	});

	// Prefer discovered actions; fall back to declared children
	const actions = discovered.length
		? discovered.map((name) => {
				const known = spec.children.find((c) => c[0] === name);
				return [name, known?.[1] || `${name} subcommand`];
			})
		: spec.children;

	let i = 0;
	for (const [name, description] of actions) {
		i++;
		const id = spec.id.replace(/[0-9a-f]{8}/i, `b${String(i).padStart(7, "0")}`);
		child(spec.folder, { id, name, description });
	}
	rm(spec.flat);
	console.log("  →", spec.folder, actions.length, "children");
}

console.log("done");
