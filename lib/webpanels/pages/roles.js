const { PermissionsBitField } = require("discord.js");
const { f, fail } = require("../fields");
const { role, chan, jump, roleName, channelName, commandAction, createViaCommand } = require("../helpers");
const { parseExpression, RequirementParseError } = require("../../roleRequirementEvaluator");
const { panelPayload } = require("../../buttonRoles");
const trackedMessages = require("../../reactionRoleCache");

function parse(expression) {
	try {
		return parseExpression(expression);
	} catch (err) {
		if (err instanceof RequirementParseError) fail(err.userMessage || err.message);
		throw err;
	}
}

function sendable(ctx, channelId) {
	const channel = ctx.guild.channels.cache.get(channelId);
	const perms = channel.permissionsFor(ctx.guild.members.me);
	if (!perms?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages])) {
		fail(`Cassie cannot send messages in #${channel.name}.`);
	}
	return channel;
}

async function deleteMessage(ctx, channelId, messageId) {
	const channel = ctx.guild.channels.cache.get(channelId);
	const msg = await channel?.messages?.fetch(messageId).catch(() => null);
	if (msg) await msg.delete().catch(() => {});
}

function uniqueRoles(entries) {
	if (new Set(entries.map((e) => e.roleId)).size !== entries.length) fail("Each role can only appear once.");
	return entries.map((e) => ({ roleId: e.roleId, label: e.label }));
}

function emojiText(ctx, key) {
	if (!key.startsWith("custom:")) return key;
	const id = key.slice(7);
	const e = ctx.guild.emojis.cache.get(id);
	return `<${e?.animated ? "a" : ""}:${e?.name || "emoji"}:${id}>`;
}

const REACTION_MODES = [
	["toggle", "Toggle: react to get, unreact to remove"],
	["group-lock", "Group lock: only one role from this message"],
	["persistent", "Persistent: stays after unreacting"],
	["reverse", "Reverse: reacting removes the role"],
];

module.exports = {
	id: "roles",
	sections: [
		{
			id: "autoroles",
			group: "Auto roles",
			title: "Auto roles",
			description: "Cassie gives members a role once they meet an activity requirement.",
			commands: ["autorole create", "autorole delete", "autorole list", "autorole progress"],
			perms: ["ManageRoles"],
			botPerms: ["ManageRoles"],
			createLabel: "Add auto role",
			empty: "No auto roles yet.",
			fields: [
				f.role("roleId", "Role", { required: true, assignable: true, createOnly: true }),
				f.text("expression", "Requirement", {
					required: true,
					maxLength: 500,
					wide: true,
					placeholder: "messageCount >= 100 AND daysInServer >= 7",
					hint: "Use messageCount, voiceSeconds or daysInServer with >=, <=, >, < or ==. Combine with AND or OR.",
				}),
			],
			async items(ctx) {
				const rows = await ctx.prisma.guildMemberRoleRequirement.findMany({ where: { guildId: ctx.guildId }, orderBy: { createdAt: "asc" } });
				return rows.map((r) => ({ id: r.id, title: roleName(ctx, r.roleId), meta: `\`${r.expression}\``, values: { roleId: r.roleId, expression: r.expression } }));
			},
			async create(ctx, v) {
				const ast = parse(v.expression);
				const exists = await ctx.prisma.guildMemberRoleRequirement.findUnique({ where: { guildId_roleId: { guildId: ctx.guildId, roleId: v.roleId } } });
				if (exists) fail("That role already has an auto role. Edit it instead.", 409);
				await ctx.prisma.guildMemberRoleRequirement.create({ data: { guildId: ctx.guildId, roleId: v.roleId, expression: v.expression, ast } });
			},
			async update(ctx, item, v) {
				await ctx.prisma.guildMemberRoleRequirement.update({ where: { id: item.id }, data: { expression: v.expression, ast: parse(v.expression) } });
			},
			remove: (ctx, item) => ctx.prisma.guildMemberRoleRequirement.delete({ where: { id: item.id } }).then(() => "Auto role removed."),
			actions: [commandAction({ id: "progress", label: "Check your own progress", button: "Show progress", build: () => "autorole progress", mode: "private" })],
		},
		{
			id: "buttonroles",
			group: "Button roles",
			title: "Button role menus",
			description: "Post a message with buttons members press to pick roles.",
			commands: ["buttonrole create", "buttonrole delete", "buttonrole list"],
			perms: ["ManageRoles"],
			botPerms: ["ManageRoles"],
			createLabel: "Create menu",
			empty: "No button role menus yet.",
			fields: [
				f.channel("channelId", "Channel", { required: true, createOnly: true }),
				f.text("title", "Title", { required: true, maxLength: 100, default: "Pick your roles" }),
				f.select("mode", "Behaviour", { options: [["toggle", "Toggle each role"], ["unique", "Only one role from this menu"]], default: "toggle" }),
				f.pairs("entries", "Buttons", {
					addLabel: "Add button",
					maxItems: 20,
					fields: [f.text("label", "Button label", { required: true, maxLength: 80 }), f.role("roleId", "Role", { required: true, assignable: true })],
				}),
			],
			async items(ctx) {
				const rows = await ctx.prisma.buttonRolePanel.findMany({ where: { guildId: ctx.guildId }, include: { entries: true }, orderBy: { createdAt: "desc" } });
				return rows.map((p) => ({
					id: p.id,
					title: p.title,
					badge: p.mode === "unique" ? "One role" : "Toggle",
					meta: `${chan(p.channelId)} · ${p.entries.map((e) => `${e.label} → ${role(e.roleId)}`).join(", ")}`,
					link: /^\d+$/.test(p.messageId) ? jump(ctx.guildId, p.channelId, p.messageId) : null,
					values: { channelId: p.channelId, messageId: p.messageId, title: p.title, mode: p.mode, entries: p.entries.map((e) => ({ label: e.label, roleId: e.roleId })) },
				}));
			},
			async create(ctx, v) {
				const entries = uniqueRoles(v.entries);
				const channel = sendable(ctx, v.channelId);
				const panel = await ctx.prisma.buttonRolePanel.create({
					data: { guildId: ctx.guildId, channelId: channel.id, messageId: `pending-${Date.now()}-${ctx.userId}`, title: v.title, mode: v.mode, entries: { create: entries } },
					include: { entries: true },
				});
				let sent;
				try {
					sent = await channel.send(panelPayload(panel));
				} catch (err) {
					await ctx.prisma.buttonRolePanel.delete({ where: { id: panel.id } });
					fail(`Cassie could not post the menu: ${err.message}`, 502);
				}
				await ctx.prisma.buttonRolePanel.update({ where: { id: panel.id }, data: { messageId: sent.id } });
				return "Menu posted.";
			},
			async update(ctx, item, v) {
				const entries = uniqueRoles(v.entries);
				const channel = ctx.guild.channels.cache.get(item.values.channelId);
				const msg = await channel?.messages?.fetch(item.values.messageId).catch(() => null);
				if (!msg) fail("The menu message is gone from Discord. Delete this menu and create a new one.", 404);
				await msg.edit(panelPayload({ id: item.id, title: v.title, mode: v.mode, entries }));
				await ctx.prisma.$transaction([
					ctx.prisma.buttonRoleEntry.deleteMany({ where: { panelId: item.id } }),
					ctx.prisma.buttonRolePanel.update({ where: { id: item.id }, data: { title: v.title, mode: v.mode, entries: { create: entries } } }),
				]);
			},
			async remove(ctx, item) {
				await ctx.prisma.buttonRolePanel.delete({ where: { id: item.id } });
				await deleteMessage(ctx, item.values.channelId, item.values.messageId);
			},
		},
		{
			id: "reactionroles",
			group: "Reaction roles",
			title: "Reaction role messages",
			description: "Members react with an emoji to get the matching role.",
			commands: ["reactionrole create", "reactionrole delete", "reactionrole list", "levelmod rrtype"],
			perms: ["ManageRoles"],
			botPerms: ["ManageRoles", "AddReactions", "ManageMessages"],
			createLabel: "Create reaction roles",
			empty: "No reaction role messages yet.",
			fields: [
				f.channel("channelId", "Channel", { required: true, createOnly: true }),
				f.pairs("entries", "Reactions", {
					createOnly: true,
					addLabel: "Add reaction",
					maxItems: 20,
					fields: [f.emoji("emoji", "Emoji", { required: true }), f.role("roleId", "Role", { required: true, assignable: true })],
				}),
				f.select("mode", "Behaviour", { options: REACTION_MODES, default: "toggle" }),
			],
			async items(ctx) {
				const [rows, modes] = await Promise.all([
					ctx.prisma.reactionRole.findMany({ where: { guildId: ctx.guildId }, include: { entries: true }, orderBy: { createdAt: "desc" } }),
					ctx.prisma.levelmodReactionMode.findMany({ where: { guildId: ctx.guildId } }),
				]);
				const modeOf = new Map(modes.map((m) => [m.messageId, m.mode]));
				return rows.map((r) => {
					const mode = modeOf.get(r.messageId) || "toggle";
					return {
						id: r.id,
						title: channelName(ctx, r.channelId),
						badge: mode,
						meta: r.entries.map((e) => `${emojiText(ctx, e.emoji)} → ${role(e.roleId)}`).join("\n"),
						link: jump(ctx.guildId, r.channelId, r.messageId),
						values: { channelId: r.channelId, messageId: r.messageId, mode },
					};
				});
			},
			async create(ctx, v) {
				if (new Set(v.entries.map((e) => e.emoji)).size !== v.entries.length) fail("Each emoji can only be used once.");
				for (const e of v.entries) {
					const custom = e.emoji.match(/^<a?:\w+:(\d+)>$/);
					if (custom && !ctx.guild.emojis.cache.has(custom[1])) fail("Custom emojis must come from this server.");
				}
				const line = `reactionrole create ${chan(v.channelId)} ${v.entries.map((e) => `${e.emoji} ${role(e.roleId)}`).join(" ")}`;
				const result = await createViaCommand(ctx, "reactionRole", {}, line, { channelId: v.channelId });
				if (v.mode !== "toggle") {
					const newest = await ctx.prisma.reactionRole.findFirst({ where: { guildId: ctx.guildId }, orderBy: { createdAt: "desc" } });
					await ctx.prisma.levelmodReactionMode.upsert({
						where: { messageId: newest.messageId },
						create: { messageId: newest.messageId, guildId: ctx.guildId, mode: v.mode },
						update: { mode: v.mode },
					});
				}
				return result;
			},
			async update(ctx, item, v) {
				await ctx.prisma.levelmodReactionMode.upsert({
					where: { messageId: item.values.messageId },
					create: { messageId: item.values.messageId, guildId: ctx.guildId, mode: v.mode },
					update: { mode: v.mode },
				});
			},
			async remove(ctx, item) {
				const { channelId, messageId } = item.values;
				await deleteMessage(ctx, channelId, messageId);
				await ctx.prisma.reactionRole.delete({ where: { id: item.id } });
				await ctx.prisma.levelmodReactionMode.deleteMany({ where: { messageId } });
				trackedMessages.delete(messageId);
			},
		},
	],
};
