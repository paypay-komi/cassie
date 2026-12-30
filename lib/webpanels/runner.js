// Runs a real Cassie text command on behalf of the signed-in dashboard user.
// The synthetic message goes through events/textCommandHandeler.js, so bot
// bans, permissions, restrictions and stats behave exactly as in Discord.

const { EventEmitter } = require("node:events");
const { Collection, PermissionsBitField, SnowflakeUtil } = require("discord.js");
const { fail } = require("./fields");

const RUN_TIMEOUT_MS = 20_000;
const COOLDOWN_MS = 800;
const lastRun = new Map();
const ECONOMY_COMMANDS = new Set(["balance", "coinflip", "daily", "leaderboard", "pay", "transactions", "work"]);
// These commands store the ID of a message they post, so that message must reach Discord.
const POSTS_TO_DISCORD = new Set(["poll", "giveaway start", "court create", "buttonrole create", "reactionrole create", "levelmod msgbuild"]);
// These commands only finish when someone clicks a button in Discord.
const NEEDS_PUBLIC = new Set(["blackjack", "marry", "divorce", "idea add", "time set"]);
const MAX_INLINE_FILE = 1_500_000;
const FILE_TYPES = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	txt: "text/plain",
	json: "application/json",
	html: "text/plain",
};

function toJSON(value) {
	if (!value) return null;
	return typeof value.toJSON === "function" ? value.toJSON() : value.data || value;
}

function walkComponents(list, out) {
	for (const raw of list || []) {
		const c = toJSON(raw);
		if (!c) continue;
		if (c.type === 10 && c.content) out.text.push(c.content);
		if ([2, 3, 5, 6, 7, 8].includes(c.type) && !c.url) out.buttons.push(c.label || "control");
		if (c.type === 12) {
			for (const item of c.items || []) if (item.media?.url) out.images.push(item.media.url);
		}
		if (c.type === 11 && c.media?.url) out.images.push(c.media.url);
		if (c.components) walkComponents(c.components, out);
		if (c.accessory) walkComponents([c.accessory], out);
	}
}

// Flatten a Discord message payload into text the dashboard can show.
function summarize(payload) {
	const p = typeof payload === "string" ? { content: payload } : payload || {};
	const out = { text: [], images: [], buttons: [] };
	if (p.content) out.text.push(String(p.content));
	for (const raw of p.embeds || []) {
		const e = toJSON(raw);
		if (!e) continue;
		const lines = [];
		if (e.author?.name) lines.push(e.author.name);
		if (e.title) lines.push(`**${e.title}**`);
		if (e.description) lines.push(e.description);
		for (const field of e.fields || []) lines.push(`**${field.name}**: ${field.value}`);
		if (e.footer?.text) lines.push(e.footer.text);
		if (lines.length) out.text.push(lines.join("\n"));
		if (e.image?.url) out.images.push(e.image.url);
		if (e.thumbnail?.url) out.images.push(e.thumbnail.url);
	}
	walkComponents(p.components, out);
	// Inline small generated files so rank cards and transcripts show up here.
	const files = [];
	for (const file of (p.files || []).slice(0, 3)) {
		const name = String(file?.name || "attachment");
		const data = file?.attachment;
		const type = FILE_TYPES[name.split(".").pop().toLowerCase()];
		if (!Buffer.isBuffer(data) || !type || data.length > MAX_INLINE_FILE) continue;
		const url = `data:${type};base64,${data.toString("base64")}`;
		if (type.startsWith("image/")) out.images.push(url);
		else files.push({ name, url });
	}
	return {
		text: out.text.join("\n\n").slice(0, 6000),
		images: out.images.filter((u) => /^(https:\/\/|data:image\/)/.test(u)).slice(0, 4),
		interactive: out.buttons.length > 0,
		files,
	};
}

function fakeCollector() {
	const collector = new EventEmitter();
	collector.stop = () => {};
	collector.collected = new Collection();
	setImmediate(() => collector.emit("end", collector.collected, "time"));
	return collector;
}

// Stand-in for a sent message when replies stay on the dashboard.
function privateMessage(channel, client, entry, initial) {
	let payload = typeof initial === "string" ? { content: initial } : { ...initial };
	// Once a command waits for clicks, keep the reply it was waiting on.
	let frozen = false;
	const msg = {
		id: SnowflakeUtil.generate(),
		channel,
		channelId: channel.id,
		guild: channel.guild,
		guildId: channel.guild?.id,
		client,
		author: client.user,
		url: `https://discord.com/channels/${channel.guild?.id}/${channel.id}`,
		components: [],
		embeds: [],
		attachments: new Collection(),
		createdTimestamp: Date.now(),
		get content() {
			return entry.text;
		},
		async edit(next) {
			if (frozen) return msg;
			payload = { ...payload, ...(typeof next === "string" ? { content: next } : next) };
			Object.assign(entry, summarize(payload));
			return msg;
		},
		async delete() {
			return msg;
		},
		async react() {
			return null;
		},
		async reply(payload) {
			return msg.edit(payload);
		},
		async fetch() {
			return msg;
		},
		async pin() {
			return msg;
		},
		createMessageComponentCollector: () => {
			frozen = true;
			entry.interactive = true;
			return fakeCollector();
		},
		createReactionCollector: fakeCollector,
		awaitMessageComponent: () => Promise.reject(new Error("time")),
		awaitReactions: async () => new Collection(),
		reactions: { cache: new Collection(), removeAll: async () => {} },
	};
	return msg;
}

async function buildMentions(guild, content) {
	const mentions = {
		users: new Collection(),
		members: new Collection(),
		roles: new Collection(),
		channels: new Collection(),
		everyone: false,
		crosspostedChannels: new Collection(),
		has(target) {
			const id = target?.id || target;
			return this.users.has(id) || this.roles.has(id) || this.channels.has(id);
		},
	};
	for (const [, id] of content.matchAll(/<@!?(\d+)>/g)) {
		const member = guild.members.cache.get(id) || (await guild.members.fetch(id).catch(() => null));
		if (member) {
			mentions.members.set(id, member);
			mentions.users.set(id, member.user);
		} else {
			const user = await guild.client.users.fetch(id).catch(() => null);
			if (user) mentions.users.set(id, user);
		}
	}
	for (const [, id] of content.matchAll(/<@&(\d+)>/g)) {
		const role = guild.roles.cache.get(id);
		if (role) mentions.roles.set(id, role);
	}
	for (const [, id] of content.matchAll(/<#(\d+)>/g)) {
		const ch = guild.channels.cache.get(id);
		if (ch) mentions.channels.set(id, ch);
	}
	return mentions;
}

function isOwnerOnly(cmd) {
	for (let node = cmd; node; node = node.parentRef) {
		if (node.permissions?.includes("botOwner")) return true;
	}
	return false;
}

function findCommand(client, path) {
	const parts = String(path || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
	if (!parts.length) return null;
	const top = client.textCommands?.get(parts[0]) || client.textCommands?.get(client.textAliases?.get(parts[0]));
	let cmd = top;
	for (const part of parts.slice(1)) {
		cmd = cmd?.subcommands?.[part];
		if (!cmd) return null;
	}
	return cmd || null;
}

function canUseChannel(channel, member) {
	const perms = channel.permissionsFor?.(member);
	return Boolean(perms?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages]));
}

// Pick a channel the member can talk in when the caller did not choose one.
function defaultChannel(guild, member, bot = null) {
	const candidates = [guild.systemChannel, ...guild.channels.cache.values()].filter(Boolean);
	return candidates.find((c) => c.type === 0 && canUseChannel(c, member) && (!bot || canUseChannel(c, bot))) || null;
}

/**
 * mode:
 *  - "private": every reply stays on the dashboard.
 *  - "quiet":   replies stay on the dashboard, but messages the command posts
 *               with channel.send (giveaways, polls) still reach Discord.
 *  - "public":  everything is posted in the channel, as if typed there.
 */
async function runCommand(ctx, input, { channelId, mode = "quiet", reference } = {}) {
	const { client, guild, member } = ctx;
	if (!member) fail("You need to be a member of this server to run commands.", 403);
	const line = String(input || "").trim();
	if (!line) fail("Enter a command to run.");
	if (line.length > 1900) fail("That command is too long.");

	const name = line.split(/ +/)[0].toLowerCase();
	const top = client.textCommands?.get(name) || client.textCommands?.get(client.textAliases?.get(name));
	if (!top) fail(`There is no command called "${name}".`);
	if (isOwnerOnly(top)) fail("Bot owner commands can only be run in Discord.", 403);
	const handler = require("../../events/textCommandHandeler");
	// Subcommands (including default ones) can be owner-only even when their parent is not.
	const { command: resolved, path } = handler.resolveNested(top, line.split(/ +/).slice(1));
	if (mode === "private" && POSTS_TO_DISCORD.has(path.join(" "))) mode = "quiet";
	if (mode !== "public" && NEEDS_PUBLIC.has(path.join(" "))) fail('This command needs buttons in Discord. Choose "Everything in Discord" to run it.');
	for (let node = resolved; node; node = node.parentRef) {
		if (isOwnerOnly(node)) fail("Bot owner commands can only be run in Discord.", 403);
	}
	if (String(top.commandId || "").startsWith("serverops-script-")) {
		const script = await client.db.prisma.serveropsScript
			.findFirst({ where: { guildId: guild.id, name: { equals: top.name, mode: "insensitive" }, enabled: true } })
			.catch(() => null);
		if (!script) fail(`There is no command called "${name}".`);
	}

	let channel = channelId
		? guild.channels.cache.get(channelId) || (await guild.channels.fetch(channelId).catch(() => null))
		: null;
	if (!channelId) {
		// Economy commands follow the server's economy channel when one is set.
		const econ = await client.db.prisma.guildEconomy
			.findUnique({ where: { guildId: guild.id }, select: { economyChannel: true } })
			.catch(() => null);
		const locked = econ?.economyChannel && guild.channels.cache.get(econ.economyChannel.replace(/[<#>]/g, ""));
		if (locked && ECONOMY_COMMANDS.has(top.name) && canUseChannel(locked, member)) channel = locked;
		channel ||= defaultChannel(guild, member, mode === "private" ? null : guild.members.me);
	}
	if (!channel || !channel.isTextBased?.()) fail("Choose a text channel to run this command in.");
	if (!canUseChannel(channel, member)) fail("You cannot send messages in that channel.", 403);
	const me = guild.members.me || (await guild.members.fetchMe());
	if (mode !== "private" && !canUseChannel(channel, me)) fail("Cassie cannot send messages in that channel.", 403);

	const key = `${guild.id}:${member.id}`;
	const now = Date.now();
	if (now - (lastRun.get(key) || 0) < COOLDOWN_MS) fail("Wait a moment before running another command.", 429);
	lastRun.set(key, now);
	if (lastRun.size > 5000) lastRun.clear();

	const guildSettings = await client.db.guild.get(guild.id).catch(() => null);
	const prefix = guildSettings?.prefix || "c.";
	const content = prefix + line;
	const replies = [];
	const webRun = { prefix, mode, executed: null, error: null };

	const capture = async (payload, post) => {
		const entry = summarize(payload);
		replies.push(entry);
		if (!post) return privateMessage(channel, client, entry, payload);
		const body = typeof payload === "string" ? { content: payload } : { ...payload };
		delete body.reply;
		const sent = await channel.send(body);
		entry.url = sent.url;
		return sent;
	};

	const channelProxy = new Proxy(channel, {
		get(target, prop) {
			if (prop === "send") return (payload) => capture(payload, mode !== "private");
			if (prop === "sendTyping") return async () => {};
			if (mode === "private" && prop === "createMessageCollector") return fakeCollector;
			if (mode === "private" && prop === "awaitMessages") return async () => new Collection();
			const value = Reflect.get(target, prop, target);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});

	const reactions = [];
	const message = {
		id: SnowflakeUtil.generate(),
		webRun,
		client,
		guild,
		guildId: guild.id,
		channel: channelProxy,
		channelId: channel.id,
		author: member.user,
		member,
		content,
		cleanContent: content,
		createdTimestamp: now,
		createdAt: new Date(now),
		mentions: await buildMentions(guild, content),
		attachments: new Collection(),
		stickers: new Collection(),
		embeds: [],
		components: [],
		reactions: { cache: new Collection(), removeAll: async () => {} },
		reference: reference || null,
		partial: false,
		deletable: false,
		webhookId: null,
		type: 0,
		url: `https://discord.com/channels/${guild.id}/${channel.id}`,
		inGuild: () => true,
		reply: (payload) => capture(payload, mode === "public"),
		edit: (payload) => capture(payload, mode === "public"),
		delete: async () => message,
		react: async (emoji) => {
			reactions.push(String(emoji));
			return null;
		},
		fetch: async () => message,
		pin: async () => message,
		fetchReference: async () => {
			if (!reference) throw new Error("No referenced message");
			const ch = guild.channels.cache.get(reference.channelId);
			return ch.messages.fetch(reference.messageId);
		},
		startThread: async () => null,
		createMessageComponentCollector: fakeCollector,
	};

	let timer;
	const timeout = new Promise((resolve) => {
		timer = setTimeout(() => resolve("timeout"), RUN_TIMEOUT_MS);
	});
	const outcome = await Promise.race([handler.execute(client, message).then(() => "done"), timeout]);
	clearTimeout(timer);

	return {
		executed: webRun.executed,
		failed: Boolean(webRun.error),
		pending: outcome === "timeout",
		replies,
		reactions,
		channelId: channel.id,
	};
}

// Turn a run into a panel result. Refusals and crashes become errors.
function runResult(run) {
	const text = run.replies.map((r) => r.text).filter(Boolean).join("\n\n");
	if (!run.executed) fail(text || "Cassie did not run that command.", 403);
	if (run.failed) fail("Cassie hit an error while running that command.", 500);
	return {
		reply: text || (run.reactions.length ? `Cassie reacted ${run.reactions.join(" ")}` : "Cassie ran the command."),
		images: run.replies.flatMap((r) => r.images),
		files: run.replies.flatMap((r) => r.files),
		interactive: run.replies.some((r) => r.interactive),
		link: run.replies.find((r) => r.url)?.url || null,
		pending: run.pending,
	};
}

module.exports = { ECONOMY_COMMANDS, POSTS_TO_DISCORD, NEEDS_PUBLIC, runCommand, runResult, findCommand, isOwnerOnly, summarize, defaultChannel };
