// Lists every command the dashboard can run and links each to the tab that manages it.
const { PermissionsBitField } = require("discord.js");
const { pages } = require("./index");
const { isOwnerOnly, ECONOMY_COMMANDS, POSTS_TO_DISCORD, NEEDS_PUBLIC } = require("./runner");
const { permLabel } = require("./engine");

// Commands managed by the hand-written dashboard tabs.
const LEGACY_TABS = {
	activity: "activity",
	alt: "altdetect",
	altguard: "altguard",
	antinuke: "security",
	antiraid: "security",
	auditlog: "auditlog",
	automod: "automod",
	autoreply: "autoreplies",
	birthday: "birthday",
	boost: "boosts",
	confess: "confessions",
	counting: "counting",
	echochamber: "echochambers",
	honeypot: "honeypot",
	invites: "invites",
	levels: "levels",
	manage: "overrides",
	"manage disable guild": "commands",
	"manage enable guild": "commands",
	"manage list guild": "commands",
	"manage reset guild": "commands",
	marriage: "marriages",
	meow: "settings",
	"mod escalation": "moderation",
	"mod invoke": "moderation",
	"mod roles": "moderation",
	rolelink: "rolelinks",
	shop: "shop",
	starboard: "starboard",
	sticky: "sticky",
	suggest: "suggestions",
	tag: "tags",
	theme: "theme",
	tickets: "tickets",
	vm: "voicemaster",
};

function tabIndex() {
	const index = new Map(Object.entries(LEGACY_TABS));
	for (const page of pages.values()) {
		for (const section of page.sections) {
			for (const cmd of section.commands || []) {
				// An exact panel match wins over a parent mapped to an older tab.
				if (!index.has(cmd)) index.set(cmd, page.id);
			}
		}
	}
	return index;
}

// Find the tab for a command path, falling back to its parent or a child.
function tabFor(index, path) {
	const parts = path.split(" ");
	for (let n = parts.length; n > 0; n--) {
		const hit = index.get(parts.slice(0, n).join(" "));
		if (hit) return hit;
	}
	for (const [cmd, tab] of index) if (cmd.startsWith(path + " ")) return tab;
	return null;
}

function permNames(list) {
	return [].concat(list || []).flatMap((p) => new PermissionsBitField(p).toArray()).map(permLabel);
}

function chain(cmd) {
	const out = [];
	for (let n = cmd; n; n = n.parentRef) out.push(n);
	return out;
}

async function listCommands(ctx) {
	const index = tabIndex();
	const scripts = new Set(
		(await ctx.prisma.serveropsScript.findMany({ where: { guildId: ctx.guildId, enabled: true }, select: { name: true } }).catch(() => [])).map((r) => String(r.name).toLowerCase()),
	);
	const out = [];
	const walk = (cmd, path, category) => {
		if (isOwnerOnly(cmd) || cmd.guildUse === false) return;
		const children = Object.values(cmd.subcommands || {}).filter((s) => s.parentRef === cmd);
		if (typeof cmd.execute === "function") {
			const nodes = chain(cmd);
			const perms = [...new Set(nodes.flatMap((n) => permNames(n.requiredUserPermissions)))];
			const ownerOnly = nodes.some((n) => n.guildOwnerOnly);
			const missing = ctx.member
				? nodes.flatMap((n) => [].concat(n.requiredUserPermissions || [])).filter((p) => !ctx.member.permissions.has(p))
				: [];
			out.push({
				path,
				description: cmd.description || "",
				usage: cmd.usage ? String(cmd.usage).replace(/\{prefix\}/g, "") : "",
				aliases: cmd.aliases || [],
				category,
				perms: ownerOnly ? ["Server owner", ...perms] : perms,
				allowed: Boolean(ctx.member) && (!ownerOnly || ctx.isGuildOwner) && (!missing.length || (ctx.modRole && nodes.some((n) => n.staffCommand || n.name === "mod"))),
				economy: ECONOMY_COMMANDS.has(path),
				posts: POSTS_TO_DISCORD.has(path),
				needsPublic: NEEDS_PUBLIC.has(path),
				args: (cmd.args?._options || []).filter((o) => o.type !== "attachment").map((o) => ({ name: o.name, type: o.type, required: Boolean(o.required), description: o.description || "" })),
				tab: tabFor(index, path),
			});
		}
		for (const child of children) walk(child, `${path} ${child.name}`, category);
	};
	for (const cmd of ctx.client.textCommands?.values() || []) {
		if (String(cmd.commandId || "").startsWith("serverops-script-") && !scripts.has(cmd.name)) continue;
		walk(cmd, cmd.name, cmd.category?.name || "Other");
	}
	return out.sort((a, b) => a.path.localeCompare(b.path));
}

module.exports = { listCommands, tabIndex, tabFor, LEGACY_TABS };
