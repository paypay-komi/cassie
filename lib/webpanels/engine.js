// Loads and saves declarative dashboard panels.
//
// A page is { id, sections: [...] }. A section can have:
//   fields + load + save   -> a settings form
//   items + create/update/remove -> a managed list
//   actions                -> one-off buttons or small forms
//   stats                  -> read-only figures
// Every write is validated here before the section's handler runs.

const { PermissionsBitField } = require("discord.js");
const db = require("../../db");
const { isBotOwner } = require("../guildGuard");
const { PanelError, fail, resolveFields, publicField, validateFields } = require("./fields");
const runner = require("./runner");

const permLabel = (name) => (name === "ManageGuild" ? "Manage Server" : name.replace(/([a-z])([A-Z])/g, "$1 $2"));

async function buildContext(req, guildId) {
	const client = req.app?.locals?.client;
	if (!client) fail("Cassie is not connected right now.", 503);
	const guild = client.guilds?.cache?.get(guildId);
	if (!guild) fail("This server is handled by another Cassie shard. Use the Discord command for now.", 503);
	const userId = req.session.user.id;
	const member = guild.members.cache.get(userId) || (await guild.members.fetch(userId).catch(() => null));
	const prisma = db.prisma;
	const staff = await prisma.levelmodStaffRole.findMany({ where: { guildId } }).catch(() => []);
	const hasKind = (kind) => staff.some((r) => r.kind === kind && member?.roles.cache.has(r.roleId));
	const ctx = {
		client,
		guild,
		guildId,
		userId,
		member,
		db,
		prisma,
		isBotOwner: isBotOwner(req.session, client),
		isGuildOwner: guild.ownerId === userId,
		dashRole: hasKind("dashboard"),
		modRole: hasKind("moderator"),
		prefix: (await db.guild.getPrefix(guildId).catch(() => "c.")) || "c.",
	};
	ctx.can = (perm) => hasPerm(ctx, perm);
	ctx.run = async (line, opts) => runner.runResult(await runner.runCommand(ctx, line, opts));
	ctx.runRaw = (line, opts) => runner.runCommand(ctx, line, opts);
	return ctx;
}

function hasPerm(ctx, perm) {
	if (ctx.isBotOwner || ctx.isGuildOwner) return true;
	if (perm === "ManageGuild" && ctx.dashRole) return true;
	const flag = PermissionsBitField.Flags[perm];
	if (flag === undefined) throw new Error(`Unknown permission ${perm}`);
	return Boolean(ctx.member?.permissions.has(flag));
}

// Returns a reason string when the viewer may not change this section.
async function denial(section, ctx) {
	if (section.guildOwnerOnly && !ctx.isGuildOwner) return "Only the server owner can change this.";
	if (section.memberOnly && !ctx.member) return "You need to be a member of this server to use this.";
	for (const perm of section.perms || []) {
		if (!hasPerm(ctx, perm)) {
			if (section.staff && ctx.modRole) continue;
			return `You need the ${permLabel(perm)} permission to change this.`;
		}
	}
	if (section.gate) {
		const reason = await section.gate(ctx);
		if (reason) return reason;
	}
	return null;
}

function botMissing(section, ctx) {
	const me = ctx.guild.members.me;
	if (!me || !section.botPerms?.length) return [];
	return section.botPerms.filter((p) => !me.permissions.has(PermissionsBitField.Flags[p])).map(permLabel);
}

async function value(v, ctx) {
	return typeof v === "function" ? v(ctx) : v;
}

async function describeAction(action, ctx) {
	const fields = await resolveFields(action.fields, ctx);
	return {
		id: action.id,
		label: action.label,
		description: action.description || "",
		button: action.button || action.label,
		confirm: action.confirm || null,
		danger: Boolean(action.danger),
		fields: fields.map(publicField),
		values: action.values ? await action.values(ctx) : undefined,
		denied: action.perms || action.gate || action.guildOwnerOnly ? await denial(action, ctx) : null,
	};
}

async function describeSection(section, ctx) {
	const base = {
		id: section.id,
		title: section.title,
		description: section.description || "",
		group: section.group || null,
		commands: (section.commands || []).map((c) => ctx.prefix + c),
	};
	try {
		const denied = await denial(section, ctx);
		// Restricted sections keep their contents private from viewers without access.
		if (denied && section.restricted) {
			return { ...base, denied, restricted: true, botMissing: [], fields: [], empty: "" };
		}
		const fields = await resolveFields(section.fields, ctx);
		const out = {
			...base,
			denied,
			botMissing: botMissing(section, ctx),
			fields: fields.map(publicField),
			saveLabel: section.saveLabel || "Save changes",
			createLabel: section.createLabel || "Add",
			empty: section.empty || "Nothing here yet.",
			canSave: Boolean(section.save),
			canCreate: Boolean(section.create),
			canUpdate: Boolean(section.update),
			canRemove: Boolean(section.remove),
			removeLabel: section.removeLabel || "Delete",
			refresh: Boolean(section.refresh),
			note: (await value(section.note, ctx)) || null,
		};
		if (section.load) out.values = await section.load(ctx);
		if (section.items) out.items = await section.items(ctx);
		if (section.stats) out.stats = await section.stats(ctx);
		if (section.itemActions) {
			out.itemActions = await Promise.all(section.itemActions.map((a) => describeAction(a, ctx)));
		}
		if (section.actions) out.actions = await Promise.all(section.actions.map((a) => describeAction(a, ctx)));
		return out;
	} catch (err) {
		console.error(`[webpanels] failed to load ${section.id}:`, err);
		return { ...base, error: err instanceof PanelError ? err.message : "This section could not be loaded." };
	}
}

async function loadPage(page, ctx) {
	const sections = [];
	for (const section of page.sections) {
		if (section.visible && !(await section.visible(ctx))) continue;
		sections.push(await describeSection(section, ctx));
	}
	return { id: page.id, sections, groups: page.groups || [] };
}

async function findItem(section, ctx, itemId) {
	const items = await section.items(ctx);
	const item = items.find((i) => String(i.id) === String(itemId));
	if (!item) fail("That entry no longer exists. Refresh the page.", 404);
	return item;
}

async function runAction(action, ctx, body, item) {
	if (!action) fail("Unknown action.", 404);
	const denied = await denial(action, ctx);
	if (denied) fail(denied, 403);
	const fields = await resolveFields(action.fields, ctx);
	const values = await validateFields(fields, body.values || {}, ctx);
	return action.run(ctx, values, item);
}

// Apply one write and return the refreshed section.
async function applyWrite(page, ctx, body) {
	const section = page.sections.find((s) => s.id === body.section);
	if (!section) fail("Unknown section.", 404);
	if (section.visible && !(await section.visible(ctx))) fail("Unknown section.", 404);
	const denied = await denial(section, ctx);
	if (denied) fail(denied, 403);

	let result;
	switch (body.op) {
		case "save": {
			if (!section.save) fail("This section cannot be saved.", 400);
			const fields = await resolveFields(section.fields, ctx);
			const values = await validateFields(fields, body.values, ctx);
			const previous = section.load ? await section.load(ctx) : {};
			result = await section.save(ctx, values, previous);
			break;
		}
		case "create": {
			if (!section.create) fail("This section cannot add entries.", 400);
			const fields = await resolveFields(section.fields, ctx);
			result = await section.create(ctx, await validateFields(fields, body.values, ctx));
			break;
		}
		case "update": {
			if (!section.update) fail("These entries cannot be edited.", 400);
			const item = await findItem(section, ctx, body.itemId);
			const fields = (await resolveFields(section.fields, ctx)).filter((f) => !f.createOnly);
			result = await section.update(ctx, item, await validateFields(fields, body.values, ctx, item.values || {}));
			break;
		}
		case "remove": {
			if (!section.remove) fail("These entries cannot be removed.", 400);
			result = await section.remove(ctx, await findItem(section, ctx, body.itemId));
			break;
		}
		case "action":
			result = await runAction(section.actions?.find((a) => a.id === body.action), ctx, body);
			break;
		case "itemAction": {
			const item = await findItem(section, ctx, body.itemId);
			const action = section.itemActions?.find((a) => a.id === body.action);
			if (action && item.actions && !item.actions.includes(action.id)) fail("That action is not available for this entry.");
			result = await runAction(action, ctx, body, item);
			break;
		}
		default:
			fail("Unknown operation.");
	}

	// Only pass known outcome keys, so a handler returning a DB row cannot leak it.
	const outcome = {};
	if (typeof result === "string") outcome.message = result;
	else if (result) {
		for (const key of ["message", "warning", "reply", "images", "files", "interactive", "link", "pending", "reload"]) {
			if (result[key] !== undefined) outcome[key] = result[key];
		}
	}
	return { ...outcome, section: await describeSection(section, ctx) };
}

module.exports = { buildContext, loadPage, applyWrite, describeSection, denial, hasPerm, permLabel };
