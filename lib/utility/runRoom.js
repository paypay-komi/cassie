"use strict";

const { ChannelType, PermissionsBitField } = require("discord.js");
const { classifyLink, redditMedia, blueskyMedia } = require("./parse");
const { getJson } = require("./http");
const { button, row, ButtonStyle } = require("./buttons");
const {
	normalizeRegion,
	hashPassword,
	verifyPassword,
	withUser,
	joinDecision,
	voteNeeded,
	tallyVote,
	chargeDecision,
} = require("./voiceGate");
const { recordAudit } = require("./audit");

const UNSUPPORTED = new Set(["x", "instagram", "tiktok", "facebook", "pinterest", "unknown"]);
const PREVIEW = new Set(["youtube", "spotify"]);

function canManage(message) {
	return Boolean(
		message.member?.permissions?.has(PermissionsBitField.Flags.ManageChannels) ||
			message.guild?.ownerId === message.author?.id,
	);
}

function voiceChannel(message, index = 0) {
	const mentioned = message.mentions?.channels?.filter?.((channel) => channel.type === ChannelType.GuildVoice);
	const fromMention = mentioned ? [...mentioned.values()][index] : null;
	if (fromMention) return fromMention;
	if (index === 0 && message.member?.voice?.channel?.type === ChannelType.GuildVoice) {
		return message.member.voice.channel;
	}
	return null;
}

async function loadGate(prisma, guildId, channelId) {
	return prisma.utilityVoiceGate.findUnique({ where: { guildId_channelId: { guildId, channelId } } });
}

async function saveGate(prisma, guildId, channelId, data) {
	return prisma.utilityVoiceGate.upsert({
		where: { guildId_channelId: { guildId, channelId } },
		create: { guildId, channelId, ...data },
		update: data,
	});
}

async function runMedia(message, args, { t }) {
	const raw = args.join(" ").trim() || message.content?.match(/https?:\/\/\S+/)?.[0];
	const link = classifyLink(raw);
	if (!link) return { text: t("mediaUsage"), error: true };
	if (UNSUPPORTED.has(link.platform)) return { text: t("mediaNo", { platform: link.platform }), error: true };
	try {
		if (link.platform === "reddit") {
			const jsonUrl = link.url.replace(/\/?$/, ".json");
			const data = await getJson(jsonUrl);
			const post = data?.[0]?.data?.children?.[0]?.data;
			const media = redditMedia(post);
			if (!media) return { text: t("mediaNo", { platform: "reddit" }), error: true };
			return { text: t("mediaOk", { platform: "Reddit", title: media.title, url: media.url }) };
		}
		if (link.platform === "bluesky") {
			const parts = new URL(link.url).pathname.split("/").filter(Boolean);
			const handle = parts[1];
			const rkey = parts[3];
			if (parts[0] !== "profile" || parts[2] !== "post" || !handle || !rkey) {
				return { text: t("mediaNo", { platform: "bluesky" }), error: true };
			}
			const uri = `at://${handle}/app.bsky.feed.post/${rkey}`;
			const data = await getJson(`https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?uris=${encodeURIComponent(uri)}`);
			const media = blueskyMedia(data?.posts?.[0]);
			if (!media) return { text: t("mediaNo", { platform: "bluesky" }), error: true };
			return { text: t("mediaOk", { platform: "Bluesky", title: media.title, url: media.url }) };
		}
		if (PREVIEW.has(link.platform)) {
			const endpoint = link.platform === "youtube"
				? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`
				: `https://open.spotify.com/oembed?url=${encodeURIComponent(link.url)}`;
			const data = await getJson(endpoint);
			const title = data?.title || link.platform;
			const thumb = data?.thumbnail_url ? `\n${data.thumbnail_url}` : "";
			return {
				text: `${t("mediaOk", { platform: link.platform, title, url: link.url })}\n${t("mediaPreview", { platform: link.platform })}${thumb}`,
			};
		}
		return { text: t("mediaNo", { platform: link.platform }), error: true };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runWaiting(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	if (!canManage(message)) return { text: t("waitStaff"), error: true };
	const sub = (args[0] || "").toLowerCase();
	const dest = voiceChannel(message, 0);
	const lobby = voiceChannel(message, 1);
	try {
		if (sub === "clear") {
			if (!dest) return { text: t("waitUsage"), error: true };
			await message.client.db.prisma.utilityVoiceGate.deleteMany({
				where: { guildId: message.guildId, channelId: dest.id },
			});
			await recordAudit(message.client.db.prisma, { guildId: message.guildId, userId: message.author.id, action: "waiting-room", detail: "clear" });
			return { text: t("waitClear") };
		}
		if (sub !== "set" || !dest || !lobby || dest.id === lobby.id) {
			return { text: !dest || !lobby ? t("waitNeedVoice") : t("waitUsage"), error: true };
		}
		await saveGate(message.client.db.prisma, message.guildId, dest.id, { waitingChannelId: lobby.id });
		await recordAudit(message.client.db.prisma, { guildId: message.guildId, userId: message.author.id, action: "waiting-room", detail: `${dest.id} ${lobby.id}` });
		return { text: t("waitSet", { lobby: lobby.name, voice: dest.name }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runVcPass(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const sub = (args[0] || "").toLowerCase();
	const channel = voiceChannel(message, 0);
	const password = args.slice(1).join(" ").trim().replace(new RegExp(`^<#${channel?.id}>\\s*`), "");
	if (!channel || !["set", "knock", "clear"].includes(sub)) return { text: t("vcPassUsage"), error: true };
	const prisma = message.client.db.prisma;
	try {
		if (sub === "set" || sub === "clear") {
			if (!canManage(message)) return { text: t("waitStaff"), error: true };
			if (sub === "clear") {
				await saveGate(prisma, message.guildId, channel.id, { passwordHash: null });
				await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "vc-password", detail: "clear" });
				return { text: t("passClear") };
			}
			if (password.length < 3) return { text: t("vcPassUsage"), error: true };
			await saveGate(prisma, message.guildId, channel.id, { passwordHash: hashPassword(password) });
			await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "vc-password", detail: "set" });
			return { text: t("passSet") };
		}
		const gate = await loadGate(prisma, message.guildId, channel.id);
		if (!gate?.passwordHash) return { text: t("passNone"), error: true };
		if (!verifyPassword(password, gate.passwordHash)) return { text: t("vcPassBad"), error: true };
		const allowUserIds = withUser(gate.allowUserIds, message.author.id, true);
		await saveGate(prisma, message.guildId, channel.id, { allowUserIds });
		await channel.permissionOverwrites.edit(message.author.id, { Connect: true }).catch(() => {});
		return { text: t("passOk", { channel: channel.name }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runRegion(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	if (!canManage(message)) return { text: t("waitStaff"), error: true };
	const sub = (args[0] || "").toLowerCase();
	const channel = voiceChannel(message, 0);
	if (!channel) return { text: t("regionUsage"), error: true };
	const prisma = message.client.db.prisma;
	const user = message.mentions?.users?.first?.();
	try {
		const gate = (await loadGate(prisma, message.guildId, channel.id)) || { allowUserIds: [], denyUserIds: [] };
		if (sub === "set") {
			const region = normalizeRegion(args[args.length - 1]);
			if (!region) return { text: t("regionBad"), error: true };
			await saveGate(prisma, message.guildId, channel.id, { region: region === "auto" ? null : region });
			await channel.setRTCRegion(region === "auto" ? null : region).catch(() => {});
			await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "vc-region", detail: region });
			return { text: t("regionSet", { channel: channel.name, region }) };
		}
		if (sub === "allow" || sub === "deny") {
			if (!user) return { text: t("regionUsage"), error: true };
			const allow = sub === "allow";
			const allowUserIds = withUser(gate.allowUserIds, user.id, allow);
			const denyUserIds = withUser(gate.denyUserIds, user.id, !allow);
			await saveGate(prisma, message.guildId, channel.id, { allowUserIds, denyUserIds });
			await channel.permissionOverwrites.edit(user.id, { Connect: allow }).catch(() => {});
			await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "vc-access", detail: `${sub} ${user.id}` });
			return { text: t(allow ? "regionAllow" : "regionDeny", { id: user.id, channel: channel.name }) };
		}
		if (sub === "reset") {
			for (const id of [...(gate.allowUserIds || []), ...(gate.denyUserIds || [])]) {
				await channel.permissionOverwrites.delete(id).catch(() => {});
			}
			await channel.setRTCRegion(null).catch(() => {});
			await saveGate(prisma, message.guildId, channel.id, { allowUserIds: [], denyUserIds: [], region: null });
			await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "vc-region", detail: "reset" });
			return { text: t("regionReset") };
		}
		return { text: t("regionUsage"), error: true };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runVoteKick(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const target = message.mentions?.members?.first?.() || message.mentions?.users?.first?.();
	const targetId = target?.id;
	if (!targetId) return { text: t("vkUsage"), error: true };
	if (targetId === message.author.id) return { text: t("vkSame"), error: true };
	const channel = message.member?.voice?.channel;
	const targetChannel = target.voice?.channelId || target.voice?.channel?.id;
	if (!channel || channel.id !== (targetChannel || target.voice?.channelId)) {
		return { text: t("vkChannel"), error: true };
	}
	const eligible = [...channel.members.values()].filter((member) => !member.user.bot && member.id !== targetId);
	if (!eligible.some((member) => member.id === message.author.id)) return { text: t("vkChannel"), error: true };
	const needed = voteNeeded(eligible.length);
	try {
		const vote = await message.client.db.prisma.utilityVoteKick.create({
			data: {
				guildId: message.guildId,
				channelId: channel.id,
				targetId,
				starterId: message.author.id,
				yesUserIds: [message.author.id],
				needed,
			},
		});
		const state = tallyVote({ yes: [message.author.id], no: [], eligible: eligible.length, needed });
		if (state === "passed") {
			await message.client.db.prisma.utilityVoteKick.update({ where: { id: vote.id }, data: { status: "passed" } });
			const member = channel.members.get(targetId);
			await member?.voice?.disconnect("vote kick").catch(() => {});
			return { text: t("vkPass", { id: targetId }) };
		}
		return {
			text: t("vkOpen", { id: targetId, yes: 1, needed }),
			rows: [row([
				button(`utility:votekick:yes:${vote.id}`, t("buttonYesVote"), ButtonStyle.Danger),
				button(`utility:votekick:no:${vote.id}`, t("buttonNoVote"), ButtonStyle.Secondary),
			])],
		};
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runCarrotVc(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const sub = (args[0] || "open").toLowerCase();
	const prisma = message.client.db.prisma;
	const economy = message.client.db.economy;
	try {
		if (sub === "set") {
			if (!message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) return { text: t("waitStaff"), error: true };
			const cost = Number(args[1]);
			if (!Number.isInteger(cost) || cost < 0 || cost > 1_000_000) return { text: t("vcUsage"), error: true };
			await prisma.utilityPaidVoice.upsert({
				where: { guildId: message.guildId },
				create: { guildId: message.guildId, cost, enabled: cost > 0 },
				update: { cost, enabled: cost > 0 },
			});
			const config = await economy.getConfig(message.guildId);
			await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "carrot-vc", detail: String(cost) });
			return { text: t("vcSet", { cost, currency: config.currencyNamePlural || "coins" }) };
		}
		const settings = await prisma.utilityPaidVoice.findUnique({ where: { guildId: message.guildId } });
		const config = await economy.getConfig(message.guildId);
		if (!config?.enabled) return { text: t("vcEconomy"), error: true };
		const balance = await economy.getBalance(message.guildId, message.author.id);
		const decision = chargeDecision({ balance, cost: settings?.cost, enabled: settings?.enabled });
		if (!decision.ok && decision.reason === "off") return { text: t("vcOff"), error: true };
		if (!decision.ok) {
			return { text: t("vcShort", { cost: decision.cost, balance: decision.balance, currency: config.currencyNamePlural }), error: true };
		}
		const name = (sub === "open" ? args.slice(1) : args).join(" ").trim().slice(0, 80) || `${message.member.displayName}'s burrow`;
		try {
			await economy.removeBalance(message.guildId, message.author.id, decision.charged, "carrotvc", "temp voice channel");
		} catch {
			return { text: t("vcShort", { cost: decision.cost, balance, currency: config.currencyNamePlural }), error: true };
		}
		const channel = await message.guild.channels.create({
			name,
			type: ChannelType.GuildVoice,
			parent: settings?.categoryId || null,
			permissionOverwrites: [
				{ id: message.author.id, allow: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak] },
				{ id: message.client.user.id, allow: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.MoveMembers, PermissionsBitField.Flags.ManageChannels] },
			],
			reason: `carrotvc for ${message.author.id}`,
		}).catch(async (error) => {
			await economy.addBalance(message.guildId, message.author.id, decision.charged, "carrotvc-refund", "channel create failed").catch(() => {});
			throw error;
		});
		if (message.member.voice?.channel) {
			await message.member.voice.setChannel(channel).catch(() => {});
		}
		return { text: t("vcOpen", { channel: channel.toString(), cost: decision.charged, currency: config.currencyNamePlural }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

module.exports = {
	runMedia,
	runWaiting,
	runVcPass,
	runRegion,
	runVoteKick,
	runCarrotVc,
	canManage,
	joinDecision,
};
