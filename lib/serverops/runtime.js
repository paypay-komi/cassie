// Discord glue for burrow features. Pure rules live in the sibling modules.
const {
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionsBitField,
	ChannelType,
} = require("discord.js");
const { getLogger } = require("../logger");
const { buildMessage } = require("../v2Reply");
const filters = require("./filters");
const logging = require("./logging");
const welcome = require("./welcome");
const alerts = require("./alerts");
const counters = require("./counters");
const script = require("./script");
const steps = require("./steps");
const community = require("./community");
const automation = require("./automation");
const cache = require("./cache");
const { DEFAULT_ACCENT } = require("./copy");

const log = getLogger("Serverops");
const emojiBursts = new Map();
const triviaRounds = new Map();

function prismaOf(client) {
	return client?.db?.prisma || null;
}

function bag(row, key) {
	const value = row?.[key];
	return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function roleIdsOf(member) {
	return member?.roles?.cache ? [...member.roles.cache.keys()] : [];
}

function permFlags(member) {
	const perms = member?.permissions;
	return {
		manageGuild: Boolean(perms?.has?.(PermissionsBitField.Flags.ManageGuild)),
		manageMessages: Boolean(perms?.has?.(PermissionsBitField.Flags.ManageMessages)),
		administrator: Boolean(perms?.has?.(PermissionsBitField.Flags.Administrator)),
	};
}

function permNames(member) {
	const flags = permFlags(member);
	return Object.entries(flags).filter(([, on]) => on).map(([name]) => name);
}

async function loadConfig(client, guildId) {
	const prisma = prismaOf(client);
	if (!prisma?.serveropsConfig?.findUnique) return null;
	return prisma.serveropsConfig.findUnique({ where: { guildId } }).catch(() => null);
}

async function mergeConfig(client, guildId, key, mutate) {
	const prisma = prismaOf(client);
	const row = await loadConfig(client, guildId);
	const next = mutate(bag(row, key));
	await prisma.serveropsConfig.upsert({
		where: { guildId },
		create: { guildId, [key]: next },
		update: { [key]: next },
	});
	return next;
}

async function postLog(guild, row, kind, data, extra = {}) {
	if (!guild || !logging.shouldLog(bag(row, "logging"), { kind, ...extra })) return;
	const channel = guild.channels?.cache?.get(bag(row, "logging").channelId);
	if (!channel?.isTextBased?.()) return;
	await channel.send(buildMessage(logging.formatLog(kind, data), DEFAULT_ACCENT)).catch(() => {});
}

function messageShape(message) {
	const attachments = message.attachments ? [...message.attachments.values()] : [];
	return {
		content: message.content || "",
		attachments: attachments.map((file) => ({ contentType: file.contentType, name: file.name })),
		stickers: message.stickers?.size || 0,
	};
}

async function punish(message, hit) {
	await message.delete().catch(() => {});
	if (hit.timeout && message.member?.timeout) {
		await message.member.timeout(hit.seconds * 1000, "Burrow filter").catch(() => {});
	}
}

async function onMessage(client, message) {
	if (!message.guild || message.author?.bot) return;
	const prisma = prismaOf(client);
	if (!prisma) return;
	const row = await loadConfig(client, message.guildId);
	const member = message.member;
	const roles = roleIdsOf(member);
	const exempt = filters.automodExempt(permFlags(member));
	const automod = bag(row, "automod");

	if (!exempt) {
		try {
			const hit = await evaluateFilters(client, message, automod, roles);
			if (hit) {
				await punish(message, hit);
				return;
			}
			const rule = (automod.channels || []).find((item) => item.channelId === message.channelId);
			if (rule) {
				const check = filters.checkSpecialChannel(rule, messageShape(message));
				if (!check.ok) {
					await message.delete().catch(() => {});
					await message.channel.send(buildMessage(`🥕 ${check.reason}.`)).catch(() => {});
					return;
				}
			}
		} catch (err) {
			log.warn("filter skipped", err?.message || err);
		}
	}

	try {
		const content = message.content || "";
		const prefix = content.trim().split(/\s+/)[0]?.toLowerCase();
		if (prefix && (client.textCommands?.has(prefix.replace(/^c\./, "")) || content.toLowerCase().startsWith("c."))) {
			const name = content.replace(/^c\./i, "").trim().split(/\s+/)[0];
			if (name) {
				await postLog(message.guild, row, "command_use", {
					userId: message.author.id,
					command: name,
					slash: false,
				}, { channelId: message.channelId, roleIds: roles });
			}
		}
	} catch {
		/* logging is best-effort */
	}

	await applyReacts(prisma, message, roles).catch(() => {});
	await applyReplies(prisma, message, roles).catch(() => {});
}

async function evaluateFilters(client, message, automod, roles) {
	if (automod.emoji?.enabled && filters.testEmojiSpam(message.content, automod.emoji)) {
		return { timeout: false };
	}
	if (automod.emoji?.enabled) {
		const key = `${message.guildId}:${message.author.id}`;
		const burst = filters.pushEmojiBurst(emojiBursts.get(key), message.content, automod.emoji);
		emojiBursts.set(key, burst.entry);
		if (burst.triggered) return { timeout: false };
	}
	if (automod.profanity?.enabled && filters.testProfanity(message.content)) return { timeout: false };
	if (automod.phishing?.enabled && filters.testPhishing(message.content).hit) return { timeout: false };
	if (automod.invites?.enabled) {
		const codes = filters.findInviteCodes(message.content).slice(0, 3);
		const codeGuilds = {};
		for (const code of codes) {
			const invite = await client.fetchInvite(code).catch(() => null);
			codeGuilds[code] = invite?.guild?.id || null;
		}
		const decision = filters.decideInvites({
			content: message.content,
			channelId: message.channelId,
			roleIds: roles,
			ownGuildId: message.guildId,
			codeGuilds,
			config: automod.invites,
		});
		if (!decision.blocked) return null;
		const prisma = prismaOf(client);
		const prev = await prisma.serveropsOffender.findUnique({
			where: { guildId_userId_filter: { guildId: message.guildId, userId: message.author.id, filter: "invite" } },
		}).catch(() => null);
		const strike = filters.nextStrike(prev, automod.invites);
		await prisma.serveropsOffender.upsert({
			where: { guildId_userId_filter: { guildId: message.guildId, userId: message.author.id, filter: "invite" } },
			create: { guildId: message.guildId, userId: message.author.id, filter: "invite", strikes: strike.strikes, lastAt: strike.lastAt },
			update: { strikes: strike.strikes, lastAt: strike.lastAt },
		}).catch(() => {});
		return { timeout: strike.timeout, seconds: strike.seconds };
	}
	return null;
}

async function applyReacts(prisma, message, roles) {
	if (!prisma.serveropsAutoReact?.findMany) return;
	const rows = await prisma.serveropsAutoReact.findMany({ where: { guildId: message.guildId }, take: 30 });
	for (const row of rows) {
		if (!automation.reactAllowed(row, { channelId: message.channelId, roleIds: roles, content: message.content })) continue;
		await message.react(row.emoji).catch(() => {});
	}
}

async function applyReplies(prisma, message, roles) {
	if (!prisma.serveropsReply?.findMany) return;
	const rows = await prisma.serveropsReply.findMany({ where: { guildId: message.guildId, enabled: true }, take: 25 });
	for (const row of rows) {
		if (!automation.replyAllowed(row, { channelId: message.channelId, roleIds: roles })) continue;
		const matched = automation.matchReply(row.trigger, message.content || "");
		if (!matched.ok) continue;
		const text = automation.fillCaptures(row.response, matched.captures);
		const embed = row.embedJson?.title ? new EmbedBuilder()
			.setColor(DEFAULT_ACCENT)
			.setTitle(String(row.embedJson.title).slice(0, 200))
			.setDescription(automation.fillCaptures(row.embedJson.description || text, matched.captures).slice(0, 2000)) : null;
		const buttons = Array.isArray(row.buttons) ? row.buttons.filter((button) => button.label && /^https?:\/\//i.test(button.url || "")).slice(0, 5) : [];
		const rowComp = buttons.length
			? [new ActionRowBuilder().addComponents(buttons.map((button) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(String(button.label).slice(0, 80)).setURL(button.url)))]
			: [];
		await message.reply({
			content: embed ? undefined : text.slice(0, 1800),
			embeds: embed ? [embed] : [],
			components: rowComp,
			allowedMentions: { parse: [] },
		}).catch(() => {});
		return;
	}
}

async function sendGreeting(guild, member, config, kind) {
	const payload = welcome.welcomePayload(config, {
		user: `<@${member.id}>`,
		username: member.displayName || member.user?.username || "bunny",
		guild: guild.name,
		count: guild.memberCount,
		bot: Boolean(member.user?.bot),
	});
	if (payload.skip) return payload;
	const channel = guild.channels?.cache?.get(config.channelId);
	if (!channel?.isTextBased?.()) return { skip: true, reason: "channel" };
	const embed = new EmbedBuilder()
		.setColor(payload.embed.color)
		.setTitle(payload.embed.title?.slice(0, 200) || null)
		.setDescription(payload.embed.description?.slice(0, 4000) || null);
	if (payload.embed.author) embed.setAuthor({ name: payload.embed.author.slice(0, 200) });
	if (payload.embed.footer) embed.setFooter({ text: payload.embed.footer.slice(0, 200) });
	if (payload.embed.image) embed.setImage(payload.embed.image);
	for (const field of payload.embed.fields || []) embed.addFields(field);
	const files = [];
	if (payload.attachmentUrl && /^https?:\/\//i.test(payload.attachmentUrl)) {
		files.push(payload.attachmentUrl);
	}
	if (payload.card) {
		const svg = welcome.buildWelcomeSvg({
			username: member.displayName || member.user?.username,
			guild: guild.name,
			text: payload.card.text || payload.embed.title,
		});
		try {
			const sharp = require("sharp");
			const png = await sharp(Buffer.from(svg)).png().toBuffer();
			files.push({ attachment: png, name: "burrow-card.png" });
			embed.setImage("attachment://burrow-card.png");
		} catch {
			/* sharp is optional at runtime */
		}
	}
	const components = payload.buttons.length
		? [new ActionRowBuilder().addComponents(payload.buttons.map((button) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(button.label).setURL(button.url)))]
		: [];
	const sent = await channel.send({
		content: payload.content || undefined,
		embeds: [embed],
		files,
		components,
		allowedMentions: { parse: [], users: [member.id], roles: payload.pingRoles },
	}).catch(() => null);
	if (sent) {
		for (const emoji of payload.reactions) await sent.react(emoji).catch(() => {});
	}
	return payload;
}

async function onMemberAdd(client, member) {
	const row = await loadConfig(client, member.guild.id);
	await postLog(member.guild, row, "member_join", { userId: member.id }, { roleIds: roleIdsOf(member) });
	const config = bag(row, "welcome");
	const payload = await sendGreeting(member.guild, member, config, "welcome").catch(() => null);
	if (payload?.pinged) {
		await mergeConfig(client, member.guild.id, "welcome", (current) => ({ ...current, lastPingAt: new Date().toISOString() })).catch(() => {});
	}
}

async function onMemberRemove(client, member) {
	const row = await loadConfig(client, member.guild.id);
	await postLog(member.guild, row, "member_leave", { userId: member.id }, { roleIds: roleIdsOf(member) });
	/* gap-dedupe: skip goodbye greeting */
}

async function onMemberUpdate(client, before, after) {
	const row = await loadConfig(client, after.guild.id);
	const events = logging.memberDiff(
		{
			userId: after.id,
			nick: before.nickname,
			roles: roleIdsOf(before),
			premiumSince: before.premiumSince,
			avatar: before.avatar,
		},
		{
			userId: after.id,
			nick: after.nickname,
			roles: roleIdsOf(after),
			premiumSince: after.premiumSince,
			avatar: after.avatar,
		},
	);
	for (const event of events) {
		await postLog(after.guild, row, event.kind, event.data, { roleIds: roleIdsOf(after) });
	}
}

async function onUserUpdate(client, before, after) {
	if (before?.avatar === after?.avatar) return;
	for (const guild of client.guilds?.cache?.values?.() || []) {
		const member = guild.members?.cache?.get(after.id);
		if (!member) continue;
		const row = await loadConfig(client, guild.id);
		await postLog(guild, row, "avatar", { userId: after.id }, { roleIds: roleIdsOf(member) });
	}
}

async function onGuildChannel(client, kind, channel) {
	const guild = channel.guild;
	if (!guild) return;
	const row = await loadConfig(client, guild.id);
	await postLog(guild, row, kind, { name: channel.name }, { channelId: channel.id });
}

async function onRole(client, kind, role) {
	const row = await loadConfig(client, role.guild.id);
	await postLog(role.guild, row, kind, { name: role.name });
}

async function onGuildUpdate(client, before, after) {
	const diff = logging.guildSettingDiff(
		{ name: before.name, description: before.description, verificationLevel: before.verificationLevel },
		{ name: after.name, description: after.description, verificationLevel: after.verificationLevel },
	);
	if (!diff) return;
	const row = await loadConfig(client, after.id);
	await postLog(after, row, diff.kind, diff.data);
}

async function onEmoji(client, kind, emoji) {
	const guild = emoji.guild;
	if (!guild) return;
	const row = await loadConfig(client, guild.id);
	await postLog(guild, row, "emoji", { detail: `${kind} ${emoji.name || "emoji"}` });
}

async function onSticker(client, kind, sticker) {
	const guild = sticker.guild;
	if (!guild) return;
	const row = await loadConfig(client, guild.id);
	await postLog(guild, row, "sticker", { detail: `${kind} ${sticker.name || "sticker"}` });
}

async function onThread(client, kind, thread) {
	const guild = thread.guild;
	if (!guild) return;
	const row = await loadConfig(client, guild.id);
	await postLog(guild, row, kind, { name: thread.name }, { channelId: thread.parentId || thread.id });
}

async function onVoice(client, before, after) {
	const guild = after.guild || before.guild;
	if (!guild) return;
	const row = await loadConfig(client, guild.id);
	const member = after.member || before.member;
	const events = logging.voiceTransition(
		{
			userId: before.id,
			channelId: before.channelId,
			mute: before.selfMute,
			deaf: before.selfDeaf,
			serverMute: before.serverMute,
			serverDeaf: before.serverDeaf,
			stream: before.streaming,
		},
		{
			userId: after.id,
			channelId: after.channelId,
			channelName: after.channel?.name,
			mute: after.selfMute,
			deaf: after.selfDeaf,
			serverMute: after.serverMute,
			serverDeaf: after.serverDeaf,
			stream: after.streaming,
		},
	);
	for (const event of events) {
		await postLog(guild, row, event.kind, event.data, { channelId: after.channelId, roleIds: roleIdsOf(member) });
	}
}

async function onAudit(client, entry) {
	const changes = typeof entry.changes?.map === "function" ? entry.changes : [...(entry.changes?.values?.() || [])];
	const classified = logging.classifyAudit(entry.action, changes.map((change) => ({
		key: change.key,
		new: change.new,
		after: change.new,
	})));
	if (!classified) return;
	const guild = entry.guild || client.guilds?.cache?.get(entry.guildId);
	if (!guild) return;
	const row = await loadConfig(client, guild.id);
	const target = entry.targetId ? ` <@${entry.targetId}>` : "";
	await postLog(guild, row, "mod_action", {
		detail: `${classified.detail}${target}`,
		moderatorId: entry.executorId,
	});
}

function scriptCommand(name) {
	return {
		name,
		commandId: `serverops-script-${name}`,
		description: "A burrow script planted by this server.",
		slash: false,
		category: { name: "Automation", emoji: "🐰", description: "Burrow tools for keeping a server cozy.", order: 26 },
		async execute(message, args) {
			return runNamedScript(message, name, args);
		},
	};
}

async function registerScripts(client) {
	const prisma = prismaOf(client);
	if (!prisma?.serveropsScript?.findMany) return;
	const rows = await prisma.serveropsScript.findMany({ where: { enabled: true } }).catch(() => []);
	for (const row of rows) {
		const name = String(row.name || "").toLowerCase();
		if (!name) continue;
		cache.rememberScript(name);
		const existing = client.textCommands?.get(name);
		if (existing && !String(existing.commandId || "").startsWith("serverops-script-")) continue;
		client.textCommands?.set(name, scriptCommand(name));
	}
	const configs = await prisma.serveropsConfig.findMany().catch(() => []);
	for (const cfg of configs) {
		cache.setPrefixFree(cfg.guildId, bag(cfg, "automod").prefixFree || []);
		cache.setAfkIgnore(cfg.guildId, bag(cfg, "community").afkIgnore || []);
	}
}

async function loadMemory(prisma, guildId, userId) {
	if (!prisma?.serveropsMemory?.findMany) return {};
	const rows = await prisma.serveropsMemory.findMany({ where: { guildId, userId } }).catch(() => []);
	const memory = {};
	for (const row of rows) memory[row.key] = row.value;
	return memory;
}

async function award(prisma, guildId, userId, key) {
	if (!community.NEKOS[key] || !prisma?.serveropsAchievement?.upsert) return;
	await prisma.serveropsAchievement.upsert({
		where: { guildId_userId_key: { guildId, userId, key } },
		create: { guildId, userId, key },
		update: {},
	}).catch(() => {});
}

function messageContext(message) {
	return {
		userId: message.author.id,
		username: message.member?.displayName || message.author.username,
		channelId: message.channelId,
		channelName: message.channel?.name || "channel",
		guildName: message.guild?.name || "burrow",
		roleIds: roleIdsOf(message.member),
		perms: permNames(message.member),
		nsfw: Boolean(message.channel?.nsfw),
		random: Math.random,
	};
}

async function runNamedScript(message, name, _args) {
	const prisma = prismaOf(message.client);
	if (!message.guild || !prisma) return null;
	const row = await prisma.serveropsScript.findUnique({
		where: { guildId_name: { guildId: message.guildId, name } },
	}).catch(() => null);
	if (!row?.enabled) return message.reply(buildMessage("🥕 That script is not planted in this burrow."));
	const ctx = messageContext(message);
	const requirements = { ...(row.requirements || {}), nsfw: Boolean(row.nsfw || row.requirements?.nsfw) };
	const gate = script.gateRequirements(requirements, ctx);
	if (!gate.ok) return message.reply(buildMessage(`🥕 ${gate.reason}.`));
	const used = await prisma.serveropsScriptUse.findUnique({
		where: { guildId_userId_name: { guildId: message.guildId, userId: message.author.id, name } },
	}).catch(() => null);
	const cool = script.cooldownReady(used?.usedAt, row.cooldownSec);
	if (!cool.ok) return message.reply(buildMessage(`🥕 ${cool.reason}. Try again <t:${Math.floor(cool.next.getTime() / 1000)}:R>.`));
	const memory = await loadMemory(prisma, message.guildId, message.author.id);
	const result = script.runScript(row.body, { ...ctx, memory });
	if (!result.ok) return message.reply(buildMessage(`🥕 That script stumbled (${result.error}). Check the lines and try again.`));
	await applyScriptEffects(message, row.effects || {}).catch(() => {});
	await prisma.serveropsScriptUse.upsert({
		where: { guildId_userId_name: { guildId: message.guildId, userId: message.author.id, name } },
		create: { guildId: message.guildId, userId: message.author.id, name, usedAt: new Date() },
		update: { usedAt: new Date() },
	}).catch(() => {});
	await award(prisma, message.guildId, message.author.id, "script_bunny");
	const lines = result.messages.map((item) => item.type === "embed"
		? `**${item.title}**\n${item.description}${item.footer ? `\n_${item.footer}_` : ""}`
		: item.text).filter(Boolean);
	return message.reply(buildMessage(lines.join("\n\n").slice(0, 1800) || "🐰 The script hopped, quietly."));
}

async function applyScriptEffects(message, effects) {
	const me = message.guild?.members?.me;
	if (effects.deleteTrigger && message.deletable) await message.delete().catch(() => {});
	if (effects.react) await message.react(effects.react).catch(() => {});
	if (effects.addRoles?.length && me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
		await message.member.roles.add(effects.addRoles).catch(() => {});
	}
	if (effects.removeRoles?.length && me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
		await message.member.roles.remove(effects.removeRoles).catch(() => {});
	}
	if (effects.purge && me?.permissions?.has(PermissionsBitField.Flags.ManageMessages)) {
		const fetched = await message.channel.messages.fetch({ limit: Math.min(20, effects.purge) }).catch(() => null);
		if (fetched) await message.channel.bulkDelete(fetched, true).catch(() => {});
	}
	if (effects.redirect) {
		const channel = message.guild.channels.cache.get(effects.redirect);
		if (channel?.isTextBased?.()) await channel.send(buildMessage(`🐰 ${message.author} hopped over from <#${message.channelId}>.`)).catch(() => {});
	}
}

async function runFunction(message, row) {
	const prisma = prismaOf(message.client);
	const compiled = Array.isArray(row.steps) ? { ok: true, steps: row.steps } : steps.compileSteps("");
	const ctx = messageContext(message);
	ctx.memory = await loadMemory(prisma, message.guildId, message.author.id);
	const result = steps.runSteps(compiled.steps, ctx);
	if (!result.ok) return { ok: false, error: result.error };
	for (const effect of result.effects) {
		if (effect.type === "addrole") await message.member?.roles?.add(effect.roleId).catch(() => {});
		if (effect.type === "removerole") await message.member?.roles?.remove(effect.roleId).catch(() => {});
		if (effect.type === "memory") {
			await prisma.serveropsMemory.upsert({
				where: { guildId_userId_key: { guildId: message.guildId, userId: message.author.id, key: effect.key } },
				create: { guildId: message.guildId, userId: message.author.id, key: effect.key, value: effect.value },
				update: { value: effect.value },
			}).catch(() => {});
		}
		if (effect.type === "coins") await grantCarrots(prisma, message.guildId, message.author.id, effect.amount).catch(() => {});
	}
	return { ok: true, messages: result.messages };
}

async function grantCarrots(prisma, guildId, userId, amount) {
	amount = Math.trunc(Number(amount) || 0);
	if (!amount || !prisma.guildEconomy) return { ok: false, reason: "economy" };
	// A server that never opened the economy still has the default one enabled.
	const economy = await prisma.guildEconomy.upsert({ where: { guildId }, create: { guildId }, update: {} }).catch(() => null);
	if (!economy?.enabled) return { ok: false, reason: "economy" };
	const key = { guildId_userId: { guildId, userId } };
	const current = await prisma.guildEconomyUser.upsert({ where: key, create: { guildId, userId }, update: {} });
	const delta = amount > 0 ? Math.min(amount, 2_147_483_647 - current.balance) : -Math.min(-amount, current.balance);
	if (!delta) return { ok: true };
	const row = await prisma.guildEconomyUser.update({
		where: key,
		data: delta > 0
			? { balance: { increment: delta }, totalEarned: { increment: delta } }
			: { balance: { decrement: -delta }, totalSpent: { increment: -delta } },
	});
	await prisma.guildEconomyTransaction?.create({
		data: { guildId, userId, type: "automation", amount: delta, balanceAfter: row.balance, description: "Automation reward" },
	}).catch(() => {});
	return { ok: true };
}

async function onInteraction(client, interaction) {
	const id = interaction.customId || "";
	if (interaction.isChatInputCommand?.()) {
		const row = await loadConfig(client, interaction.guildId);
		await postLog(interaction.guild, row, "command_use", {
			userId: interaction.user.id,
			command: interaction.commandName,
			slash: true,
		}, { channelId: interaction.channelId });
		return;
	}
	if (!interaction.isButton?.() || !id.startsWith("serverops:")) return;
	const prisma = prismaOf(client);
	if (!prisma) return;
	try {
		/* gap-dedupe: use c.giveaway */
		if (false && id.startsWith("serverops:gw:")) return enterGiveaway(interaction, id.slice("serverops:gw:".length));
		if (id.startsWith("serverops:fn:")) return pressFunction(interaction, id.slice("serverops:fn:".length));
		if (id.startsWith("serverops:trivia:")) return answerTrivia(interaction, id);
		if (id.startsWith("serverops:sug:")) return reviewButton(interaction, "suggestion", id);
		if (id.startsWith("serverops:confess:")) return reviewButton(interaction, "confession", id);
	} catch (err) {
		log.warn("button failed", err?.message || err);
		if (!interaction.replied && !interaction.deferred) {
			await interaction.reply({ content: "🥕 That button slipped. Nothing else changed.", ephemeral: true }).catch(() => {});
		}
	}
}

async function enterGiveaway(interaction, giveawayId) {
	const prisma = prismaOf(interaction.client);
	const row = await prisma.serveropsGiveaway.findUnique({ where: { id: giveawayId } });
	if (!row || row.ended) {
		return interaction.reply({ content: "🥕 That giveaway has already been tucked away.", ephemeral: true });
	}
	if (!row.global && row.guildId !== interaction.guildId) {
		return interaction.reply({ content: "🥕 This giveaway lives in another burrow.", ephemeral: true });
	}
	await prisma.serveropsGiveawayEntry.upsert({
		where: { giveawayId_userId: { giveawayId, userId: interaction.user.id } },
		create: { giveawayId, userId: interaction.user.id, guildId: interaction.guildId || row.guildId },
		update: {},
	});
	return interaction.reply({ content: "🐰 You're in the hop. Press again later only if you already entered — your paw is counted once.", ephemeral: true });
}

async function pressFunction(interaction, key) {
	const prisma = prismaOf(interaction.client);
	const row = await prisma.serveropsFunction.findFirst({
		where: { guildId: interaction.guildId, buttonKey: key, enabled: true },
	});
	if (!row) return interaction.reply({ content: "🥕 That button's function was filled in.", ephemeral: true });
	const fake = {
		client: interaction.client,
		guild: interaction.guild,
		guildId: interaction.guildId,
		channel: interaction.channel,
		channelId: interaction.channelId,
		author: interaction.user,
		member: interaction.member,
	};
	const result = await runFunction(fake, row);
	if (!result.ok) return interaction.reply({ content: `🥕 That function stumbled (${result.error}).`, ephemeral: true });
	return interaction.reply({ content: (result.messages.join("\n") || "🐰 Done.").slice(0, 1800), ephemeral: true });
}

async function answerTrivia(interaction, customId) {
	const [, , roundId, choice] = customId.split(":");
	const round = triviaRounds.get(roundId);
	if (!round || round.userId !== interaction.user.id) {
		return interaction.reply({ content: "🥕 That trivia carrot belongs to whoever dug it up.", ephemeral: true });
	}
	triviaRounds.delete(roundId);
	const graded = community.gradeTrivia(round.question, choice);
	const prisma = prismaOf(interaction.client);
	if (graded.correct) {
		await prisma.serveropsTriviaScore.upsert({
			where: { guildId_userId_category: { guildId: interaction.guildId, userId: interaction.user.id, category: round.question.category } },
			create: { guildId: interaction.guildId, userId: interaction.user.id, category: round.question.category, score: 1 },
			update: { score: { increment: 1 } },
		}).catch(() => {});
		const total = await prisma.serveropsTriviaScore.findMany({ where: { guildId: interaction.guildId, userId: interaction.user.id } }).catch(() => []);
		const sum = total.reduce((acc, row) => acc + row.score, 0);
		if (sum >= 5) await award(prisma, interaction.guildId, interaction.user.id, "trivia_carrot");
	}
	return interaction.reply({
		content: graded.correct ? "🐰 Correct. A carrot for your burrow board." : "🥕 Not that one. The burrow board stays put.",
		ephemeral: true,
	});
}

async function reviewButton(interaction, kind, customId) {
	const parts = customId.split(":");
	const action = parts[2];
	const id = parts[3];
	const flags = permFlags(interaction.member);
	if (action === "re") {
		const prisma = prismaOf(interaction.client);
		const row = await prisma.serveropsConfession.findUnique({ where: { id } });
		if (!row) return interaction.reply({ content: "🥕 That confession is gone.", ephemeral: true });
		const blocks = await prisma.serveropsConfessionBlock.findMany({ where: { guildId: row.guildId, userId: row.authorId } }).catch(() => []);
		if (community.confessionBlocked(blocks, row.authorId, interaction.user.id)) {
			return interaction.reply({ content: "🥕 That bunny asked not to get replies from you.", ephemeral: true });
		}
		if (!interaction.channel?.threads) return interaction.reply({ content: "🥕 I can't spin a thread here.", ephemeral: true });
		const thread = await interaction.message?.startThread?.({ name: `confession ${id.slice(-4)}` }).catch(() => null)
			|| await interaction.channel.threads.create({ name: `confession ${id.slice(-4)}`, startMessage: interaction.message?.id }).catch(() => null);
		if (thread) {
			await prisma.serveropsConfession.update({ where: { id }, data: { threadId: thread.id } }).catch(() => {});
		}
		return interaction.reply({ content: thread ? "🐰 A quiet thread is open." : "🥕 I couldn't open a thread.", ephemeral: true });
	}
	const decision = community.decideReview({ flags, allowEmpty: true }, action === "ok" ? "approve" : action === "no" ? "deny" : action);
	if (!decision.ok) return interaction.reply({ content: `🥕 ${decision.reason}.`, ephemeral: true });
	const prisma = prismaOf(interaction.client);
	const model = kind === "suggestion" ? prisma.serveropsSuggestion : prisma.serveropsConfession;
	const row = await model.findUnique({ where: { id } });
	if (!row || row.guildId !== interaction.guildId) return interaction.reply({ content: "🥕 That's not in this burrow.", ephemeral: true });
	await model.update({ where: { id }, data: { status: decision.status, response: decision.response } });
	return interaction.reply({ content: `🐰 Marked ${decision.status}. ${decision.response}`, ephemeral: true });
}

function rememberRound(roundId, round) {
	triviaRounds.set(roundId, round);
}

function guildSnapshot(guild) {
	const channels = [...(guild.channels?.cache?.values?.() || [])];
	const members = [...(guild.members?.cache?.values?.() || [])];
	const withRole = {};
	for (const member of members) {
		for (const roleId of roleIdsOf(member)) {
			withRole[roleId] = (withRole[roleId] || 0) + 1;
		}
	}
	const online = members.filter((member) => member.presence?.status && member.presence.status !== "offline").length;
	return {
		members: guild.memberCount || members.length,
		users: members.filter((member) => !member.user?.bot).length,
		bots: members.filter((member) => member.user?.bot).length,
		roles: guild.roles?.cache?.size || 0,
		text: channels.filter((channel) => channel.type === ChannelType.GuildText).length,
		voice: channels.filter((channel) => channel.type === ChannelType.GuildVoice).length,
		category: channels.filter((channel) => channel.type === ChannelType.GuildCategory).length,
		stage: channels.filter((channel) => channel.type === ChannelType.GuildStageVoice).length,
		forum: channels.filter((channel) => channel.type === ChannelType.GuildForum).length,
		emojis: guild.emojis?.cache?.size || 0,
		boosts: guild.premiumSubscriptionCount || 0,
		tier: guild.premiumTier || 0,
		online,
		offline: Math.max(0, (guild.memberCount || members.length) - online),
		voiceMembers: channels.filter((channel) => channel.isVoiceBased?.()).reduce((sum, channel) => sum + (channel.members?.size || 0), 0),
		withRole,
	};
}

async function fetchJson(url, options = {}) {
	const res = await fetch(url, {
		...options,
		signal: AbortSignal.timeout(8000),
		headers: {
			Accept: "application/json, application/xml, text/xml, */*",
			"User-Agent": "CassieDiscordBot",
			...(options.headers || {}),
		},
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	const type = res.headers.get("content-type") || "";
	if (type.includes("json")) return res.json();
	return res.text();
}

async function itemsForAlert(alert) {
	if (alert.kind === "recommend") return [alerts.dailyPick(new Date())];
	if (alert.kind === "critter") {
		const spec = alerts.critterUrl(alert.target);
		const body = await fetchJson(spec.url);
		const url = spec.kind === "cat" ? body?.[0]?.url : body?.url;
		const bucket = String(Math.floor(Date.now() / (Math.max(5, alert.everyMin) * 60000)));
		return url ? [{ id: bucket, title: spec.kind === "cat" ? "A cat wandered by" : "A bunny wandered by", url, kind: spec.kind }] : [];
	}
	if (alert.kind === "youtube") {
		const target = encodeURIComponent(alert.target);
		const query = String(alert.target).startsWith("UC") ? `channel_id=${target}` : `user=${target}`;
		const xml = await fetchJson(`https://www.youtube.com/feeds/videos.xml?${query}`);
		return alerts.parseYoutubeRss(xml);
	}
	if (alert.kind === "reddit") {
		const sub = encodeURIComponent(String(alert.target).replace(/^r\//, ""));
		const body = await fetchJson(`https://www.reddit.com/r/${sub}/new.json?limit=5`);
		return alerts.parseReddit(body);
	}
	if (alert.kind === "bluesky") {
		const body = await fetchJson(`https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(alert.target)}&limit=5`);
		return alerts.parseBluesky(body);
	}
	if (alert.kind === "kick") {
		const body = await fetchJson(`https://kick.com/api/v2/channels/${encodeURIComponent(alert.target)}`);
		if (body?.slug == null) body.slug = alert.target;
		return alerts.parseKick(body);
	}
	if (alert.kind === "anime") {
		const query = `query ($search: String) { Media(search: $search, type: ANIME, isAdult: false) { id title { romaji english } siteUrl nextAiringEpisode { episode airingAt } } }`;
		const body = await fetchJson("https://graphql.anilist.co", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ query, variables: { search: alert.target } }),
		});
		return alerts.parseAiring(body);
	}
	if (alert.kind === "animenews") {
		const xml = await fetchJson("https://myanimelist.net/rss/news.xml");
		return alerts.parseNewsRss(xml);
	}
	return [];
}

async function tick(client) {
	const prisma = prismaOf(client);
	if (!prisma?.serveropsAlert?.findMany) return;
	const now = new Date();
	const dueAlerts = await prisma.serveropsAlert.findMany({ where: { enabled: true } }).catch(() => []);
	for (const alert of dueAlerts) {
		if (!alerts.alertDue(alert, now.getTime())) continue;
		try {
			const items = await itemsForAlert(alert);
			const { fresh, nextId } = alerts.freshItems(items, alert.lastId);
			await prisma.serveropsAlert.update({
				where: { id: alert.id },
				data: { checkedAt: now, lastId: nextId || alert.lastId },
			});
			const guild = client.guilds?.cache?.get(alert.guildId);
			const channel = guild?.channels?.cache?.get(alert.channelId);
			if (!channel?.isTextBased?.()) continue;
			for (const item of fresh.slice(0, 3)) {
				const rendered = alerts.renderAlert(alert, item);
				const embed = new EmbedBuilder().setColor(DEFAULT_ACCENT).setDescription(rendered.text.slice(0, 4000));
				if (rendered.displayName) embed.setAuthor({ name: rendered.displayName.slice(0, 80), iconURL: rendered.avatarUrl || undefined });
				if (item.url && alert.kind === "critter") embed.setImage(item.url);
				await channel.send({
					content: rendered.ping ? `<@&${rendered.ping}>` : undefined,
					embeds: [embed],
					allowedMentions: rendered.ping ? { parse: [], roles: [rendered.ping] } : { parse: [] },
				}).catch(() => {});
			}
		} catch (err) {
			log.warn(`alert ${alert.kind} skipped`, err?.message || err);
			await prisma.serveropsAlert.update({ where: { id: alert.id }, data: { checkedAt: now } }).catch(() => {});
		}
	}

	const schedules = await prisma.serveropsSchedule.findMany({
		where: { enabled: true, nextRun: { lte: now } },
		take: 20,
	}).catch(() => []);
	for (const row of schedules) {
		const guild = client.guilds?.cache?.get(row.guildId);
		for (const channelId of (row.channelIds || []).slice(0, 10)) {
			const channel = guild?.channels?.cache?.get(channelId);
			if (channel?.isTextBased?.()) await channel.send(buildMessage(row.content.slice(0, 1800), DEFAULT_ACCENT)).catch(() => {});
		}
		const following = automation.nextRun({
			intervalMin: row.intervalMin,
			weekdays: row.weekdays,
			hour: row.hour,
			minute: row.minute,
			from: now,
		});
		await prisma.serveropsSchedule.update({
			where: { id: row.id },
			data: following ? { nextRun: following } : { enabled: false },
		}).catch(() => {});
	}

	const giveaways = await prisma.serveropsGiveaway.findMany({
		where: { ended: false, endsAt: { lte: now } },
		include: { entries: true },
		take: 10,
	}).catch(() => []);
	for (const row of giveaways) await finishGiveaway(client, row).catch(() => {});

	await syncCounters(client).catch(() => {});
	await syncBirthdayRoles(client).catch(() => {});
}

async function finishGiveaway(client, row) {
	const prisma = prismaOf(client);
	const guild = client.guilds?.cache?.get(row.guildId);
	const roleMap = {};
	for (const entry of row.entries || []) {
		const member = guild?.members?.cache?.get(entry.userId);
		roleMap[entry.userId] = roleIdsOf(member);
	}
	const pool = community.expandEntries((row.entries || []).map((entry) => entry.userId), roleMap, row.bonusRoles || []);
	const winners = community.drawWinners(pool, row.winnerCount);
	await prisma.serveropsGiveaway.update({
		where: { id: row.id },
		data: { ended: true, winnerIds: winners.join(","), paid: row.prizeKind !== "carrots" },
	});
	if (row.prizeKind === "carrots") {
		for (const grant of community.prizeGrants(row, winners)) {
			const paid = await grantCarrots(prisma, row.guildId, grant.userId, grant.amount).catch(() => null);
			if (paid?.ok) await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { paid: true } }).catch(() => {});
		}
	}
	const channel = guild?.channels?.cache?.get(row.channelId);
	const text = winners.length
		? `🐰 **${row.prize}** — winners: ${winners.map((id) => `<@${id}>`).join(", ")}`
		: `🥕 **${row.prize}** ended with no paws in the burrow.`;
	if (row.messageId && channel?.messages) {
		const message = await channel.messages.fetch(row.messageId).catch(() => null);
		if (message) await message.edit(buildMessage(text, DEFAULT_ACCENT)).catch(() => {});
		else if (channel?.isTextBased?.()) await channel.send(buildMessage(text, DEFAULT_ACCENT)).catch(() => {});
	}
}

async function syncCounters(client) {
	const prisma = prismaOf(client);
	const rows = await prisma.serveropsCounter.findMany({ where: { enabled: true }, take: 30 }).catch(() => []);
	for (const row of rows) {
		const guild = client.guilds?.cache?.get(row.guildId);
		const channel = guild?.channels?.cache?.get(row.channelId);
		if (!channel?.setName) continue;
		const name = counters.counterName(row, guildSnapshot(guild));
		if (name && name !== channel.name) await channel.setName(name).catch(() => {});
	}
}

async function syncBirthdayRoles(client) {
	const prisma = prismaOf(client);
	const configs = await prisma.serveropsConfig.findMany().catch(() => []);
	const birthdays = await prisma.userBirthday.findMany().catch(() => []);
	const zones = await prisma.userTimezone.findMany({ select: { userId: true, minsOffset: true } }).catch(() => []);
	const tzMap = new Map((zones || []).map((zone) => [zone.userId, zone.minsOffset || 0]));
	const birthdayLib = require("../birthday");
	const nowMs = Date.now();
	for (const cfg of configs) {
		const rules = bag(cfg, "community").birthday;
		if (!rules?.birthdayRoleId) continue;
		const guild = client.guilds?.cache?.get(cfg.guildId);
		if (!guild) continue;
		const todayIds = birthdays.filter((row) => {
			const local = birthdayLib.localParts(nowMs, tzMap.get(row.userId) || 0);
			return local.month === row.month && local.day === row.day;
		}).map((row) => row.userId);
		const role = guild.roles?.cache?.get(rules.birthdayRoleId);
		const holders = role?.members ? [...role.members.keys()] : [];
		const userRoles = {};
		for (const userId of todayIds) userRoles[userId] = roleIdsOf(guild.members?.cache?.get(userId));
		const plan = community.birthdayRolePlan({ todayIds, holders, rules, userRoles });
		for (const userId of plan.add) {
			const member = guild.members?.cache?.get(userId) || await guild.members?.fetch(userId).catch(() => null);
			if (member) await member.roles.add(rules.birthdayRoleId).catch(() => {});
		}
		for (const userId of plan.remove) {
			const member = guild.members?.cache?.get(userId);
			if (member) await member.roles.remove(rules.birthdayRoleId).catch(() => {});
		}
	}
}

module.exports = {
	bag,
	permFlags,
	loadConfig,
	mergeConfig,
	onMessage,
	onMemberAdd,
	onMemberRemove,
	onMemberUpdate,
	onUserUpdate,
	onGuildChannel,
	onRole,
	onGuildUpdate,
	onEmoji,
	onSticker,
	onThread,
	onVoice,
	onAudit,
	onInteraction,
	registerScripts,
	runNamedScript,
	runFunction,
	tick,
	rememberRound,
	guildSnapshot,
	award,
	scriptCommand,
};
