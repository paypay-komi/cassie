"use strict";

const { ChannelType, PermissionsBitField } = require("discord.js");
const { evaluate, formatResult, MathError } = require("./math");
const { parseUnitQuery } = require("./units");
const { parseForex, parseTranslateArgs, minecraftRenderUrl, mapLangSearch, mapWiki, mapRedditSearch, weatherSummary, formatResults } = require("./parse");
const { convertAmount, formatMoney, fallbackQuote } = require("./currency");
const { getJson, readImage } = require("./http");
const { parseHex, rgbToHex, randomColor } = require("./color");
const { generatePassword } = require("./password");
const { encodeBase64, decodeBase64 } = require("./base64");
const { parseCustomEmoji } = require("./emoji");
const crypto = require("crypto");
const { pageLinks, botInviteUrl } = require("./links");
const { recordAudit } = require("./audit");
const { setLanguage, readLanguage } = require("./language");
const { normalizeLanguage } = require("./i18n");
const { button, row, ButtonStyle } = require("./buttons");
const { ACCENT } = require("./theme");

function clip(text, max = 3500) {
	const value = String(text || "");
	return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

async function runCalculator(message, args, { t }) {
	const expr = args.join(" ").trim();
	if (!expr) return { text: t("mathUsage"), error: true };
	try {
		const result = formatResult(evaluate(expr));
		return { text: t("mathResult", { expr: clip(expr, 200), result }) };
	} catch (error) {
		const detail = error instanceof MathError ? error.message : "nope";
		return { text: t("mathBad", { detail }), error: true };
	}
}

async function runUnits(message, args, { t }) {
	const parsed = parseUnitQuery(args.join(" "));
	if (!parsed) {
		return { text: args.length ? t("unitsBad") : t("unitsUsage"), error: true };
	}
	return { text: t("unitsResult", parsed) };
}

async function runForex(message, args, { t }) {
	const parsed = parseForex(args.join(" "));
	if (!parsed) return { text: t("forexUsage"), error: true };
	let quote = null;
	let noteKey = "forexLive";
	try {
		const data = await getJson(`https://api.frankfurter.app/latest?from=${parsed.from}`);
		if (data?.rates) quote = { base: data.base || parsed.from, rates: data.rates };
	} catch {
		quote = null;
	}
	if (!quote || convertAmount(parsed.amount, parsed.from, parsed.to, quote) == null) {
		quote = fallbackQuote();
		noteKey = "forexBackup";
	}
	const value = convertAmount(parsed.amount, parsed.from, parsed.to, quote);
	if (value == null) return { text: t("forexBad"), error: true };
	return {
		text: t("forexResult", {
			amount: parsed.amount,
			from: parsed.from,
			result: formatMoney(value),
			to: parsed.to,
			note: t(noteKey),
		}),
	};
}

async function runTranslate(message, args, { t, lang }) {
	const parsed = parseTranslateArgs(args, lang === "pt-BR" ? "pt" : lang);
	if (!parsed) return { text: t("trUsage"), error: true };
	try {
		const data = await getJson(
			`https://api.mymemory.translated.net/get?q=${encodeURIComponent(parsed.text)}&langpair=${parsed.from}|${parsed.to}`,
		);
		const text = data?.responseData?.translatedText;
		if (!text) return { text: t("trFail", { detail: "empty" }), error: true };
		return { text: t("trResult", { from: parsed.from, to: parsed.to, text: clip(text, 1500) }) };
	} catch (error) {
		return { text: t("trFail", { detail: error.message }), error: true };
	}
}

async function langSearch(query) {
	const key = process.env.LANGSEARCH_API_KEY;
	if (!key) return { missingKey: true };
	const data = await getJson("https://api.langsearch.com/v1/web-search", {
		method: "POST",
		headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
		body: JSON.stringify({ query, summary: true }),
	});
	return { rows: mapLangSearch(data) };
}

async function runWebSearch(message, args, { t }) {
	const query = args.join(" ").trim();
	if (!query) return { text: t("searchUsage"), error: true };
	try {
		const found = await langSearch(query);
		if (found.missingKey) {
			return { text: t("searchNoKey", { url: `https://www.google.com/search?q=${encodeURIComponent(query)}` }) };
		}
		if (!found.rows.length) return { text: t("searchEmpty"), error: true };
		return { text: t("searchHeader", { title: "Web", body: clip(formatResults(found.rows)) }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runImageSearch(message, args, { t }) {
	const query = args.join(" ").trim();
	if (!query) return { text: t("searchUsage"), error: true };
	const link = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`;
	try {
		const found = await langSearch(`${query} images`);
		if (found.missingKey) return { text: t("searchNoKey", { url: link }) };
		const images = (found.rows || []).filter((row) => /\.(png|jpe?g|gif|webp)(\?|$)/i.test(row.url));
		const rows = images.length ? images : found.rows;
		if (!rows?.length) return { text: `${t("searchEmpty")}\n${link}`, error: true };
		return { text: t("searchHeader", { title: "Images", body: clip(`${formatResults(rows)}\n\n${link}`) }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runYtSearch(message, args, { t }) {
	const query = args.join(" ").trim();
	if (!query) return { text: t("searchUsage"), error: true };
	const link = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
	try {
		const found = await langSearch(`site:youtube.com ${query}`);
		if (found.missingKey) return { text: t("searchNoKey", { url: link }) };
		const rows = (found.rows || []).filter((row) => /youtu\.?be/.test(row.url));
		if (!rows.length) return { text: `${t("searchEmpty")}\n${link}` };
		return { text: t("searchHeader", { title: "YouTube", body: clip(formatResults(rows)) }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runRedditSearch(message, args, { t }) {
	const query = args.join(" ").trim();
	if (!query) return { text: t("searchUsage"), error: true };
	try {
		const data = await getJson(`https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&limit=5&sort=relevance`);
		const rows = mapRedditSearch(data);
		if (!rows.length) return { text: t("searchEmpty"), error: true };
		return { text: t("searchHeader", { title: "Reddit", body: clip(formatResults(rows)) }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runWiki(message, args, { t }) {
	const query = args.join(" ").trim();
	if (!query) return { text: t("searchUsage"), error: true };
	try {
		const data = await getJson(
			`https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=3&namespace=0&format=json`,
		);
		const rows = mapWiki(data);
		if (!rows.length) return { text: t("searchEmpty"), error: true };
		return { text: t("searchHeader", { title: "Wikipedia", body: clip(formatResults(rows, 3)) }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runWeather(message, args, { t }) {
	const parts = [...args];
	let unit = "celsius";
	let unitLabel = "C";
	const last = (parts[parts.length - 1] || "").toLowerCase();
	if (last === "f" || last === "c") {
		unit = last === "f" ? "fahrenheit" : "celsius";
		unitLabel = last.toUpperCase();
		parts.pop();
	}
	const city = parts.join(" ").trim();
	if (!city) return { text: t("weatherUsage"), error: true };
	try {
		const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
		const place = geo?.results?.[0];
		if (!place) return { text: t("weatherMiss"), error: true };
		const forecast = await getJson(
			`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code&temperature_unit=${unit}`,
		);
		const current = forecast?.current;
		if (!current) return { text: t("weatherMiss"), error: true };
		return {
			text: t("weatherResult", {
				place: [place.name, place.country].filter(Boolean).join(", "),
				temp: current.temperature_2m,
				unit: unitLabel,
				summary: weatherSummary(current.weather_code),
			}),
		};
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runLyrics(message, args, { t }) {
	const query = args.join(" ").trim();
	if (!query) return { text: t("lyricsUsage"), error: true };
	try {
		const rows = await getJson(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
		const song = Array.isArray(rows) ? rows.find((row) => row.plainLyrics) || rows[0] : null;
		if (!song) return { text: t("lyricsEmpty"), error: true };
		if (!song.plainLyrics && !song.instrumental) return { text: t("lyricsEmpty"), error: true };
		const lyrics = clip(song.plainLyrics || "(instrumental)", 1500);
		return {
			text: t("lyricsBody", {
				title: song.trackName || query,
				artist: song.artistName || "",
				lyrics: lyrics || "(instrumental)",
			}),
		};
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runGithub(message, args, { t }) {
	const name = (args[0] || "").replace(/^@/, "");
	if (!/^[A-Za-z0-9-]{1,39}$/.test(name)) return { text: t("ghUsage"), error: true };
	try {
		const user = await getJson(`https://api.github.com/users/${encodeURIComponent(name)}`, {
			headers: { Accept: "application/vnd.github+json" },
		});
		if (!user?.login) return { text: t("ghMiss"), error: true };
		return {
			text: t("ghResult", {
				login: user.login,
				bio: clip(user.bio || "No bio yet.", 300),
				followers: user.followers ?? 0,
				repos: user.public_repos ?? 0,
				url: user.html_url,
			}),
		};
	} catch (error) {
		if (error.status === 404) return { text: t("ghMiss"), error: true };
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runKick(message, args, { t }) {
	const slug = (args[0] || "").replace(/^@/, "").toLowerCase();
	if (!/^[a-z0-9_]{2,25}$/.test(slug)) return { text: t("kickUsage"), error: true };
	try {
		const data = await getJson(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`);
		const followers = data?.followers_count ?? data?.followersCount ?? "?";
		const live = data?.livestream ? "live" : "offline";
		return {
			text: t("kickResult", {
				name: data?.user?.username || data?.slug || slug,
				followers,
				live,
				url: `https://kick.com/${slug}`,
			}),
		};
	} catch {
		return { text: t("kickMiss"), error: true };
	}
}

async function runMc(message, args, { t }, kind) {
	const name = args[kind ? 0 : 0];
	const render = minecraftRenderUrl(name, kind || "skin");
	if (!render) return { text: args.length ? t("mcBad") : t("mcUsage"), error: true };
	return { text: t("mcResult", render) };
}

async function runSwatch(message, args, { t }) {
	const color = parseHex(args[0] || "");
	if (!color) return { text: args.length ? t("colorBad") : t("colorUsage"), error: true };
	return { text: t("colorResult", color), color: color.int };
}

async function runRgb(message, args, { t }) {
	const color = rgbToHex(args[0], args[1], args[2]);
	if (!color) return { text: args.length ? t("rgbBad") : t("rgbUsage"), error: true };
	return { text: t("colorResult", color), color: color.int };
}

async function runRandomColor(message, args, { t }) {
	const color = randomColor();
	return { text: t("randResult", color), color: color.int };
}

async function runPick(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const role = message.mentions?.roles?.first?.();
	let members;
	try {
		members = role ? [...role.members.values()] : [...(await message.guild.members.fetch()).values()];
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
	const pool = members.filter((member) => !member.user?.bot);
	if (!pool.length) return { text: t("pickNone"), error: true };
	const picked = pool[crypto.randomInt(pool.length)];
	return { text: t("pickResult", { id: picked.id }) };
}

async function runPassword(message, args, { t }) {
	const plain = args.some((arg) => arg.toLowerCase() === "plain");
	const lengthArg = args.find((arg) => /^\d+$/.test(arg));
	try {
		const password = generatePassword({ length: lengthArg ? Number(lengthArg) : 20, symbols: !plain });
		return { text: t("passResult", { password }) };
	} catch {
		return { text: t("passBad"), error: true };
	}
}

async function runB64(message, args, { t }, mode) {
	const text = args.join(" ").trim();
	if (!text) return { text: t(mode === "enc" ? "b64encUsage" : "b64decUsage"), error: true };
	if (mode === "enc") return { text: t("b64Result", { text: encodeBase64(text) }) };
	const decoded = decodeBase64(text);
	if (!decoded.ok) return { text: t("b64bad"), error: true };
	return { text: t("b64Result", { text: clip(decoded.text, 1500) }) };
}

async function runJumbo(message, args, { t }) {
	const emoji = parseCustomEmoji(args[0] || "");
	if (!emoji) return { text: args.length ? t("emojiBad") : t("emojiUsage"), error: true };
	return { text: t("emojiResult", emoji) };
}

async function bannerOf(user) {
	const full = user.banner ? user : await user.fetch().catch(() => user);
	return full.bannerURL?.({ size: 512, extension: "png" }) || null;
}

async function runUserBanner(message, args, { t }) {
	const user = message.mentions?.users?.first?.() || message.author;
	try {
		const url = await bannerOf(user);
		if (!url) return { text: t("bannerNone", { user: user.username }), error: true };
		return { text: t("bannerResult", { user: user.username, url }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

function guildAsset(message, key, missingKey, t) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const url = message.guild[key]?.({ size: 512, extension: "png" });
	if (!url) return { text: t(missingKey), error: true };
	return { text: t("bannerResult", { user: message.guild.name, url }) };
}

async function runServerIcon(message, args, ctx) {
	return guildAsset(message, "iconURL", "iconNone", ctx.t);
}
async function runServerBanner(message, args, ctx) {
	return guildAsset(message, "bannerURL", "bannerGuildNone", ctx.t);
}
async function runServerSplash(message, args, ctx) {
	return guildAsset(message, "discoverySplashURL", "splashNone", ctx.t);
}

async function runEmojiList(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const emojis = [...message.guild.emojis.cache.values()].sort((a, b) => a.name.localeCompare(b.name));
	if (!emojis.length) return { text: t("emojiEmpty"), error: true };
	const list = emojis.slice(0, 40).map((emoji) => emoji.toString()).join(" ");
	const more = emojis.length > 40 ? `\n+${emojis.length - 40}` : "";
	return { text: t("emojiList", { count: emojis.length, list: list + more }) };
}

async function runRoleLadder(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const roles = [...message.guild.roles.cache.values()].sort((a, b) => b.position - a.position);
	if (!roles.length) return { text: t("rolesEmpty"), error: true };
	const list = roles.slice(0, 40).map((role) => `${role.position}. ${role.name}`).join("\n");
	const more = roles.length > 40 ? `\n+${roles.length - 40}` : "";
	return { text: t("rolesList", { list: list + more }) };
}

async function runRoleMembers(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const role = message.mentions?.roles?.first?.();
	if (!role) return { text: t("membersUsage"), error: true };
	const members = [...role.members.values()];
	if (!members.length) return { text: t("membersEmpty"), error: true };
	const list = members.slice(0, 30).map((member) => `<@${member.id}>`).join(", ");
	const more = members.length > 30 ? `\n+${members.length - 30}` : "";
	return { text: t("membersList", { role: role.name, count: members.length, list: list + more }) };
}

const CHANNEL_TYPES = {
	[ChannelType.GuildText]: "text",
	[ChannelType.GuildVoice]: "voice",
	[ChannelType.GuildCategory]: "category",
	[ChannelType.GuildAnnouncement]: "announcement",
	[ChannelType.GuildStageVoice]: "stage",
	[ChannelType.GuildForum]: "forum",
	[ChannelType.PublicThread]: "thread",
	[ChannelType.PrivateThread]: "private thread",
};

async function runChannel(message, args, { t }) {
	const channel = message.mentions?.channels?.first?.() || message.channel;
	if (!channel) return { text: t("needGuild"), error: true };
	const extra = [
		channel.topic ? `**Topic:** ${clip(channel.topic, 200)}` : "",
		channel.rateLimitPerUser ? `**Slowmode:** ${channel.rateLimitPerUser}s` : "",
		channel.nsfw ? "**NSFW:** yes" : "",
	].filter(Boolean).join("\n");
	return {
		text: t("channelResult", {
			name: channel.name || "channel",
			type: CHANNEL_TYPES[channel.type] || "channel",
			id: channel.id,
			extra,
		}),
	};
}

async function runInvitePeek(message, args, { t }) {
	const raw = args[0] || "";
	const code = raw.split("/").filter(Boolean).pop();
	if (!code || !/^[\w-]{2,32}$/.test(code)) return { text: t("inviteUsage"), error: true };
	try {
		const invite = await message.client.fetchInvite(code);
		const expires = invite.expiresAt ? `**Expires:** ${invite.expiresAt.toISOString()}` : "**Expires:** not soon";
		return {
			text: t("inviteResult", {
				name: invite.guild?.name || "Invite",
				members: invite.memberCount ?? "?",
				channel: invite.channel?.name || "?",
				inviter: invite.inviter?.username || "unknown",
				expires,
			}),
		};
	} catch {
		return { text: t("inviteBad"), error: true };
	}
}

async function runLink(message, args, { t }, key) {
	const links = pageLinks();
	if (key === "invite") {
		const direct = botInviteUrl(message.client?.user?.id);
		return { text: t("linksInvite", { url: `${links.invite}\n${direct}` }) };
	}
	if (key === "support") return { text: t("linksSupport", { url: links.support }) };
	if (key === "changes") return { text: t("linksChanges", { url: links.changelog }) };
	if (key === "legal") return { text: t("linksLegal", { terms: links.terms, privacy: links.privacy }) };
	return { text: t("linksDocs", { url: links.docs }) };
}

async function saveNote(message, kind, content, targetId) {
	const prisma = message.client.db.prisma;
	await prisma.utilityFeedback.create({
		data: {
			userId: message.author.id,
			guildId: message.guildId || null,
			kind,
			targetId: targetId || null,
			content: content.slice(0, 1000),
		},
	});
}

async function runFeedback(message, args, { t }) {
	const content = args.join(" ").trim();
	if (!content) {
		return {
			text: t("feedbackUsage"),
			rows: [row([button("utility:feedback:open", t("feedbackButton"), ButtonStyle.Primary)])],
		};
	}
	try {
		await saveNote(message, "feedback", content, null);
		return { text: t("feedbackSaved") };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runReport(message, args, { t }) {
	const kind = (args[0] || "").toLowerCase();
	if (kind === "user") {
		const user = message.mentions?.users?.first?.();
		const reason = args.slice(1).filter((part) => !part.startsWith("<@")).join(" ").trim();
		if (!user || !reason) return { text: t("reportUsage"), error: true };
		try {
			await saveNote(message, "report-user", reason, user.id);
			return { text: t("reportSaved") };
		} catch (error) {
			return { text: t("failed", { detail: error.message }), error: true };
		}
	}
	if (kind === "server") {
		if (!message.guild) return { text: t("needGuild"), error: true };
		const reason = args.slice(1).join(" ").trim();
		if (!reason) return { text: t("reportUsage"), error: true };
		try {
			await saveNote(message, "report-server", reason, message.guild.id);
			return { text: t("reportSaved") };
		} catch (error) {
			return { text: t("failed", { detail: error.message }), error: true };
		}
	}
	return { text: t("reportUsage"), error: true };
}

function isBotOwner(message) {
	const owners = message.client?.owners || [];
	return owners.includes(message.author?.id);
}

async function runPartners(message, args, { t }) {
	const prisma = message.client?.db?.prisma;
	const sub = (args[0] || "").toLowerCase();
	if (sub === "add" || sub === "remove") {
		if (!isBotOwner(message)) return { text: t("badInput", { detail: "bot owner only" }), error: true };
	}
	try {
		if (sub === "add") {
			const [name, url, ...rest] = args.slice(1).join(" ").split("|").map((part) => part.trim());
			if (!name || !/^https?:\/\//i.test(url || "")) return { text: t("partnersUsage"), error: true };
			await prisma.utilityPartner.create({
				data: { name: name.slice(0, 80), inviteUrl: url.slice(0, 300), description: rest.join("|").trim().slice(0, 200), addedBy: message.author.id },
			});
			return { text: t("partnersAdded") };
		}
		if (sub === "remove") {
			const name = args.slice(1).join(" ").trim();
			const rowFound = await prisma.utilityPartner.findFirst({ where: { name } });
			if (!rowFound) return { text: t("partnersEmpty"), error: true };
			await prisma.utilityPartner.delete({ where: { id: rowFound.id } });
			return { text: t("partnersRemoved") };
		}
		const rows = await prisma.utilityPartner.findMany({ orderBy: { createdAt: "asc" }, take: 20 });
		if (!rows.length) return { text: t("partnersEmpty") };
		const list = rows.map((item) => `**${item.name}** — ${item.inviteUrl}${item.description ? `\n${item.description}` : ""}`).join("\n\n");
		return { text: t("partnersList", { list: clip(list) }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runLang(message, args, { t }) {
	const prisma = message.client?.db?.prisma;
	const scopeWord = (args[0] || "").toLowerCase();
	if (!args.length) {
		const user = (await readLanguage(prisma, "user", message.author?.id)) || "en";
		const guild = message.guildId ? (await readLanguage(prisma, "guild", message.guildId)) || "en" : "—";
		return { text: t("langShow", { user, guild }) };
	}
	if (scopeWord === "reset") {
		try {
			await prisma.utilityLanguage.deleteMany({ where: { scope: "user", scopeId: message.author.id } });
			return { text: t("langSet", { lang: "en", scope: "you" }) };
		} catch (error) {
			return { text: t("failed", { detail: error.message }), error: true };
		}
	}
	const scope = scopeWord === "server" || scopeWord === "guild" ? "guild" : scopeWord === "user" || scopeWord === "me" ? "user" : null;
	const code = normalizeLanguage(args[1]);
	if (!scope || !code) return { text: scope ? t("langBad") : t("langUsage"), error: true };
	if (scope === "guild") {
		if (!message.guild) return { text: t("needGuild"), error: true };
		if (!message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) {
			return { text: t("waitStaff"), error: true };
		}
	}
	try {
		await setLanguage(prisma, scope, scope === "guild" ? message.guildId : message.author.id, code);
		await recordAudit(prisma, {
			guildId: message.guildId,
			userId: message.author.id,
			action: "language",
			detail: `${scope} ${code}`,
		});
		return { text: t("langSet", { lang: code, scope: scope === "guild" ? "this server" : "you" }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runPrefix(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	const prisma = message.client.db.prisma;
	const which = (args[0] || "").toLowerCase();
	const flag = (args[1] || "").toLowerCase();
	try {
		const current = (await prisma.utilityMentionPrefix.findUnique({ where: { guildId: message.guildId } })) || {
			mentionOn: true,
			nameOn: true,
		};
		if (!which) {
			return { text: t("prefixSet", { mention: current.mentionOn ? "on" : "off", name: current.nameOn ? "on" : "off" }) };
		}
		if (!message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) {
			return { text: t("waitStaff"), error: true };
		}
		if (!["mention", "name"].includes(which) || !["on", "off"].includes(flag)) return { text: t("prefixUsage"), error: true };
		const data = {
			mentionOn: which === "mention" ? flag === "on" : current.mentionOn,
			nameOn: which === "name" ? flag === "on" : current.nameOn,
		};
		await prisma.utilityMentionPrefix.upsert({
			where: { guildId: message.guildId },
			create: { guildId: message.guildId, ...data },
			update: data,
		});
		await recordAudit(prisma, { guildId: message.guildId, userId: message.author.id, action: "mention-prefix", detail: `${which} ${flag}` });
		return { text: t("prefixSet", { mention: data.mentionOn ? "on" : "off", name: data.nameOn ? "on" : "off" }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runProfile(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	if (!message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) {
		return { text: t("waitStaff"), error: true };
	}
	const sub = (args[0] || "").toLowerCase();
	const rest = args.slice(1).join(" ").trim();
	try {
	if (sub === "name") {
			if (!rest || rest.length > 32) return { text: t("profileUsage"), error: true };
			await message.guild.members.editMe({ nick: rest, reason: "botprofile" });
		} else if (sub === "bio") {
			if (rest.length > 190) return { text: t("badInput", { detail: "190" }), error: true };
			await message.guild.members.editMe({ bio: rest || null, reason: "botprofile" });
		} else if (sub === "avatar" || sub === "banner") {
			const source = message.attachments?.first?.()?.url || (/^https?:\/\//i.test(rest) ? rest : "");
			if (!source) return { text: t("profileUsage"), error: true };
			const bytes = await readImage(source);
			await message.guild.members.editMe({ [sub]: bytes, reason: "botprofile" });
		} else if (sub === "reset") {
			await message.guild.members.editMe({ nick: null, bio: null, avatar: null, banner: null, reason: "botprofile reset" });
		} else {
			return { text: t("profileUsage"), error: true };
		}
		await message.client.db.prisma.utilityBotProfile.upsert({
			where: { guildId: message.guildId },
			create: { guildId: message.guildId, updatedBy: message.author.id, nick: sub === "name" ? rest : null, bio: sub === "bio" ? rest : null },
			update: {
				updatedBy: message.author.id,
				// Keep the stored copy in step so the dashboard shows current values.
				...(sub === "name" ? { nick: rest } : {}),
				...(sub === "bio" ? { bio: rest || null } : {}),
				...(sub === "reset" ? { nick: null, bio: null } : {}),
			},
		});
		await recordAudit(message.client.db.prisma, { guildId: message.guildId, userId: message.author.id, action: "bot-profile", detail: sub });
		return { text: t("profileSet") };
	} catch (error) {
		return { text: t("profileFail", { detail: error.message }), error: true };
	}
}

async function runAudit(message, args, { t }) {
	if (!message.guild) return { text: t("needGuild"), error: true };
	if (!message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) {
		return { text: t("waitStaff"), error: true };
	}
	try {
		const rows = await message.client.db.prisma.utilityAuditEntry.findMany({
			where: { guildId: message.guildId },
			orderBy: { createdAt: "desc" },
			take: 10,
		});
		if (!rows.length) return { text: t("auditEmpty") };
		const lines = rows.map((row) => `• <@${row.userId}> — ${row.action}${row.detail ? ` (${clip(row.detail, 80)})` : ""}`).join("\n");
		return { text: t("auditHeader", { lines }) };
	} catch (error) {
		return { text: t("failed", { detail: error.message }), error: true };
	}
}

async function runMcSkin(message, args, ctx) {
	return runMc(message, args, ctx, "skin");
}

async function runMcRender(message, args, ctx) {
	const kind = (args[0] || "").toLowerCase();
	if (["avatar", "head", "body"].includes(kind)) return runMc(message, args.slice(1), ctx, kind);
	return runMc(message, args, ctx, "body");
}

const runInviteLink = (message, args, ctx) => runLink(message, args, ctx, "invite");
const runSupportLink = (message, args, ctx) => runLink(message, args, ctx, "support");
const runChangesLink = (message, args, ctx) => runLink(message, args, ctx, "changes");
const runLegalLink = (message, args, ctx) => runLink(message, args, ctx, "legal");
const runDocsLink = (message, args, ctx) => runLink(message, args, ctx, "docs");
const runEncode = (message, args, ctx) => runB64(message, args, ctx, "enc");
const runDecode = (message, args, ctx) => runB64(message, args, ctx, "dec");

module.exports = {
	runCalculator, runUnits, runForex, runTranslate, runWebSearch, runImageSearch, runYtSearch,
	runMcSkin, runMcRender, runInviteLink, runSupportLink, runChangesLink, runLegalLink, runDocsLink,
	runEncode, runDecode,
	runRedditSearch, runWiki, runWeather, runLyrics, runGithub, runKick, runMc, runSwatch, runRgb,
	runRandomColor, runPick, runPassword, runB64, runJumbo, runUserBanner, runServerIcon,
	runServerBanner, runServerSplash, runEmojiList, runRoleLadder, runRoleMembers, runChannel,
	runInvitePeek, runLink, runFeedback, runReport, runPartners, runLang, runPrefix, runProfile,
	runAudit, saveNote, ACCENT,
};
