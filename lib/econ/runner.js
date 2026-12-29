/**
 * Shared reply/side-effect path for burrow-econ prefix commands.
 * Each command file imports a named logic action and calls finish().
 */

const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	PermissionsBitField,
} = require("discord.js");
const { buildMessage } = require("../v2Reply");
const { dispatch, userOf, recordRoom, sweepRooms, bindSession, guildOf } = require("./logic");
const { render, noticeText, carriedText, ACCENT } = require("./text");
const { MONEY_COMMANDS } = require("./commands");
const log = require("../logger").getLogger("Econ");
const store = require("./store");
const ai = require("./ai");
const { refundCredit } = require("./ai");

const CATEGORY = {
	name: "Economy",
	emoji: "💰",
	description: "Currency, rewards, and voting.",
	order: 50,
};

function stripMentions(args) {
	return (args || []).filter((token) => !/^<(?:@!?|@&|#)\d+>$/.test(token));
}

function actorFrom(message) {
	const perms = message.member?.permissions;
	return {
		manageGuild: Boolean(perms?.has?.(PermissionsBitField.Flags.ManageGuild)),
		roleIds: [...(message.member?.roles?.cache?.keys?.() || [])],
	};
}

function rows(buttons) {
	return (buttons || []).slice(0, 5).map((group) =>
		new ActionRowBuilder().addComponents(
			group.slice(0, 5).map((btn) =>
				new ButtonBuilder()
					.setCustomId(btn.id)
					.setLabel(String(btn.label).slice(0, 80))
					.setStyle(ButtonStyle.Secondary),
			),
		),
	);
}

async function applyServerCoin(message, coin) {
	const econ = message.client.db.economy;
	const note = coin.op === "give" ? "Shop admin gift" : "Shop admin take";
	if (coin.op === "give") {
		await econ.addBalance(message.guildId, coin.userId, coin.amount, "shopadmin", note);
		return;
	}
	await econ.removeBalance(message.guildId, coin.userId, coin.amount, "shopadmin", note);
}

async function undoShopLog(guildId) {
	await store.mutate((world) => {
		const g = world.guilds[guildId];
		if (g?.shopLog?.length) g.shopLog.pop();
	}).catch(() => {});
}

async function postNotices(message, notices) {
	if (!message.guild || !notices?.length) return;
	for (const notice of notices) {
		const text = noticeText(notice);
		if (notice.channelId && text) {
			const channel = message.guild.channels.cache.get(notice.channelId);
			if (channel?.send) {
				await channel.send(buildMessage(text, ACCENT)).catch(() => {});
			}
		}
		if (notice.roleId && notice.userId) {
			const member = await message.guild.members.fetch(notice.userId).catch(() => null);
			if (member) await member.roles.add(notice.roleId).catch(() => {});
		}
	}
}

async function finishAi(message, result) {
	try {
		const answer = await ai.complete(result.aiCall);
		if (result.aiCall.sessionId) {
			await store.mutate((world) => {
				const session = world.sessions.find((s) => s.id === result.aiCall.sessionId);
				if (session) ai.appendMessage(session, "assistant", answer);
			});
		}
		return answer;
	} catch {
		await store.mutate((world) => {
			refundCredit(userOf(world, message.author.id));
			if (result.aiCall.sessionId) {
				const session = world.sessions.find((s) => s.id === result.aiCall.sessionId);
				if (session?.messages?.length) session.messages.pop();
			}
		}).catch(() => {});
		return "The storyteller didn't answer. Your credit was put back.";
	}
}

async function openPrivateRoom(message, quote) {
	const econ = message.client.db.economy;
	try {
		await econ.removeBalance(
			message.guildId,
			message.author.id,
			quote.cost,
			"econ_room",
			`Private room ${quote.hours}h`,
		);
	} catch (err) {
		if (err?.message === "Insufficient balance") {
			return { ok: false, error: "broke", cost: quote.cost, currency: "server" };
		}
		throw err;
	}
	try {
		const thread = await message.channel.threads.create({
			name: quote.name.slice(0, 90),
			type: ChannelType.PrivateThread,
			invitable: false,
			autoArchiveDuration: 60,
		});
		await thread.members.add(message.author.id).catch(() => {});
		const saved = await store.mutate((world) => {
			const due = sweepRooms(world, Date.now());
			const recorded = recordRoom(world, {
				id: `room${Date.now().toString(36)}`,
				guildId: message.guildId,
				ownerId: message.author.id,
				threadId: thread.id,
				name: quote.name,
				expiresAt: quote.expiresAt,
				closed: false,
			});
			return { recorded, due };
		});
		for (const room of saved.due || []) {
			if (!room.threadId) continue;
			const ch = await message.client.channels.fetch(room.threadId).catch(() => null);
			if (ch?.setArchived) await ch.setArchived(true, "Private room rental ended").catch(() => {});
		}
		return { ...saved.recorded, cost: quote.cost };
	} catch {
		await econ.addBalance(
			message.guildId,
			message.author.id,
			quote.cost,
			"econ_room_refund",
			"Private room refund",
		).catch(() => {});
		return { ok: false, error: "thread" };
	}
}

async function collectFiles(message) {
	const { getImageAttachments, prepareImageAttachments } = require("../chatVision");
	const attachments = [...(message.attachments?.values?.() || [])];
	const videos = attachments.filter((a) => String(a.contentType || "").startsWith("video/"));
	const images = getImageAttachments(message);
	if (!images.length && videos.length) return [{ kind: "video" }];
	if (!images.length) return [];
	const prepared = await prepareImageAttachments(images);
	return prepared.images.map((img) => ({ kind: "image", data: img.data }));
}

async function collectHistory(message, clean) {
	if (!message.channel?.messages?.fetch) return [];
	const limit = Math.min(40, Math.max(5, Number(clean[0]) || 25));
	const fetched = await message.channel.messages.fetch({ limit }).catch(() => null);
	if (!fetched) return [];
	return [...fetched.values()]
		.reverse()
		.filter((row) => row.author && !row.author.bot && row.content)
		.map((row) => ({ name: row.author.username, text: row.content.slice(0, 240) }));
}

/**
 * Prepare ctx, run actionFn inside store.mutate, handle side effects, render, reply.
 * actionFn receives the full ctx (world + args/userId/…) and returns the action result.
 * opts: { images?: boolean, history?: boolean }
 */
async function finish(message, name, args, actionFn, opts = {}) {
	const now = Date.now();
	const clean = stripMentions(args);
	let files = [];
	let history = [];
	if (opts.images) files = await collectFiles(message);
	if (opts.history) history = await collectHistory(message, clean);

	const money = MONEY_COMMANDS.has(name);
	if (money && !message.guild) {
		return message.reply(buildMessage(render(name, { ok: false, error: "no_guild" }).text, ACCENT));
	}

	let result;
	let currency = null;
	let carried = 0;
	try {
		if (message.guild && (money || name === "shopadmin" || name === "iteminfo")) {
			currency = await message.client.db.economy.getConfig(message.guildId);
			if (money && !currency.enabled) {
				const { renderGuildThemeMessage } = require("../themes");
				const text = await renderGuildThemeMessage(message.client.db.prisma, message.guildId, "economyDisabled");
				return message.reply(buildMessage(text, ACCENT));
			}
		}
		const act = (world) => {
			const ctx = {
				world,
				args: clean,
				userId: message.author.id,
				guildId: message.guildId,
				channelId: message.channelId,
				actor: actorFrom(message),
				now,
				mentionIds: [...(message.mentions?.users?.keys?.() || [])].filter((id) => id !== message.author.id),
				channelMention: message.mentions?.channels?.first?.()?.id || null,
				roleMention: message.mentions?.roles?.first?.()?.id || null,
				files: files.map((f) => ({ kind: f.kind })),
				images: files.filter((f) => f.kind === "image"),
				history,
			};
			if (ctx.userId) {
				const u = userOf(world, ctx.userId);
				u._now = now;
			}
			return actionFn(ctx);
		};
		if (money) {
			const out = await store.mutateServer({ guildId: message.guildId, userId: message.author.id, name }, act);
			result = out.result;
			currency = out.config;
			carried = out.carried;
		} else {
			result = await store.mutate(act);
			if (name === "shopadmin" || name === "aipersona") require("../../events/econChat").invalidate();
		}
	} catch (err) {
		log.error(`${name} failed:`, err);
		return message.reply(buildMessage("The economy ledger is unavailable right now. Nothing was changed.", ACCENT));
	}

	if (result?.serverCoin) {
		try {
			await applyServerCoin(message, result.serverCoin);
		} catch (err) {
			await undoShopLog(message.guildId);
			if (err?.message === "Insufficient balance") {
				result = { ok: false, error: "broke", cost: result.serverCoin.amount, currency: "server" };
			} else {
				result = { ok: false, error: "usage" };
			}
		}
	}
	if (result?.ok && name === "privateroom" && result.action === "quote") {
		const opened = await openPrivateRoom(message, result);
		if (opened?.ok === false && opened.error === "broke") {
			result = { ok: false, error: "broke", cost: opened.cost };
		} else if (opened?.ok) {
			result = opened;
		} else if (opened?.error) {
			result = { ok: false, error: opened.error };
		}
	}
	if (result?.ok && result.action === "open" && result.session && message.channel?.threads) {
		try {
			const thread = await message.channel.threads.create({
				name: result.title.slice(0, 90),
				autoArchiveDuration: 60,
			});
			await store.mutate((world) => bindSession(world, result.session.id, thread.id));
			await thread.send(buildMessage(`**${result.title}**\nSay \`c.aithread say ...\` here, or keep talking in this thread with that command.`, ACCENT)).catch(() => {});
		} catch {
			const sessionId = result.session.id;
			await store.mutate((world) => {
				world.sessions = world.sessions.filter((s) => s.id !== sessionId);
			}).catch(() => {});
			result = { ok: false, error: "chat_thread" };
		}
	}
	if (result?.ok && result.aiCall) {
		const answer = await finishAi(message, result);
		result = { ...result, answer };
	}
	if (result?.ok && result.notices) await postNotices(message, result.notices);
	if (result?.ok && name === "shopadmin" && result.action === "member") {
		const balance = await message.client.db.economy.getBalance(message.guildId, result.target).catch(() => null);
		if (balance != null) result.serverBalance = balance;
	}

	const view = render(name, result, currency);
	let text = view.text;
	if (carried) text += `\n${carriedText(carried, currency)}`;
	const payload = buildMessage(text, ACCENT);
	const buttonRows = rows(view.buttons);
	if (buttonRows.length) payload.components.push(...buttonRows);
	return message.reply(payload);
}

// Returns { result, currency, carried } for a button press.
async function runButton(messageLike, name, args) {
	const act = (world) => dispatch(name, {
		world,
		args,
		userId: messageLike.userId,
		guildId: messageLike.guildId,
		channelId: messageLike.channelId,
		actor: messageLike.actor,
		now: Date.now(),
		mentionIds: [],
		easterRoll: undefined,
	});
	if (!MONEY_COMMANDS.has(name)) return { result: await store.mutate(act), currency: null, carried: 0 };
	return store.mutateServer({ guildId: messageLike.guildId, userId: messageLike.userId, name }, act)
		.then(({ result, config, carried }) => ({ result, currency: config, carried }));
}

module.exports = {
	finish,
	CATEGORY,
	stripMentions,
	actorFrom,
	runButton,
	guildOf,
};
