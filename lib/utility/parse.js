"use strict";

const LANGS = new Set(["en", "es", "pt", "pt-br", "ru"]);

function minecraftName(input) {
	const name = String(input || "").trim();
	if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return null;
	return name;
}

function minecraftRenderUrl(name, kind) {
	const safe = minecraftName(name);
	if (!safe) return null;
	const part = kind === "avatar" || kind === "head" || kind === "body" || kind === "skin" ? kind : "body";
	return {
		kind: part,
		name: safe,
		url: `https://mc-heads.net/${part}/${encodeURIComponent(safe)}/128`,
	};
}

function parseForex(text) {
	const match = String(text || "").trim().match(/^(\d+(?:\.\d+)?)\s+([A-Za-z]{3})\s+(?:to\s+)?([A-Za-z]{3})$/i);
	if (!match) return null;
	return { amount: Number(match[1]), from: match[2].toUpperCase(), to: match[3].toUpperCase() };
}

function parseTranslateArgs(args, fallbackTo = "en") {
	const list = [...(args || [])];
	if (!list.length) return null;
	let from = "en";
	let to = fallbackTo === "pt-BR" ? "pt" : fallbackTo;
	if (list[0]?.toLowerCase() === "from" && list[2]?.toLowerCase() === "to" && LANGS.has(list[1]?.toLowerCase()) && LANGS.has(list[3]?.toLowerCase())) {
		from = list[1].toLowerCase();
		to = list[3].toLowerCase();
		list.splice(0, 4);
	} else if (LANGS.has(list[0]?.toLowerCase())) {
		to = list[0].toLowerCase();
		from = to === "en" ? "es" : "en";
		list.shift();
	} else if (to === "en") {
		from = "es";
	}
	const text = list.join(" ").trim();
	if (!text) return null;
	if (from === "pt-br") from = "pt";
	if (to === "pt-br") to = "pt";
	return { from, to, text: text.slice(0, 450) };
}

function classifyLink(input) {
	let url;
	try {
		url = new URL(String(input || "").trim());
	} catch {
		return null;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return null;
	const host = url.hostname.replace(/^www\./, "").toLowerCase();
	let platform = "unknown";
	if (host === "reddit.com" || host.endsWith(".reddit.com")) platform = "reddit";
	else if (host === "bsky.app" || host.endsWith(".bsky.app")) platform = "bluesky";
	else if (host === "youtu.be" || host.endsWith("youtube.com")) platform = "youtube";
	else if (host === "x.com" || host === "twitter.com" || host.endsWith(".x.com")) platform = "x";
	else if (host.endsWith("spotify.com")) platform = "spotify";
	else if (host.endsWith("instagram.com")) platform = "instagram";
	else if (host.endsWith("tiktok.com")) platform = "tiktok";
	else if (host.endsWith("facebook.com") || host === "fb.watch") platform = "facebook";
	else if (host.includes("pinterest.")) platform = "pinterest";
	return { platform, url: url.toString(), host };
}

function mapLangSearch(data) {
	const rows = data?.data?.webPages?.value || [];
	return rows
		.map((row) => ({
			title: String(row.name || "Untitled").slice(0, 120),
			snippet: String(row.snippet || "").slice(0, 180),
			url: String(row.url || ""),
		}))
		.filter((row) => row.url.startsWith("http"));
}

function mapWiki(data) {
	if (!Array.isArray(data) || data.length < 4) return [];
	const titles = data[1] || [];
	const blurbs = data[2] || [];
	const urls = data[3] || [];
	return titles.map((title, i) => ({
		title,
		snippet: blurbs[i] || "",
		url: urls[i] || "",
	})).filter((row) => row.url);
}

function mapRedditSearch(data) {
	const children = data?.data?.children || [];
	return children.map((child) => {
		const post = child.data || {};
		return {
			title: String(post.title || "post").slice(0, 140),
			snippet: `r/${post.subreddit || "reddit"} · ${post.score || 0} up`,
			url: post.permalink ? `https://www.reddit.com${post.permalink}` : "",
		};
	}).filter((row) => row.url);
}

function redditMedia(post) {
	if (!post) return null;
	if (typeof post.url === "string" && /\.(png|jpe?g|gif|webp|mp4)$/i.test(post.url)) {
		return { title: post.title || "Reddit", url: post.url };
	}
	const redditVideo = post.media?.reddit_video?.fallback_url || post.secure_media?.reddit_video?.fallback_url;
	if (redditVideo) return { title: post.title || "Reddit", url: redditVideo };
	return null;
}

function blueskyMedia(post) {
	const images = post?.embed?.images || post?.record?.embed?.images || [];
	const first = images[0];
	const url = first?.fullsize || first?.url;
	if (!url) return null;
	return { title: post?.record?.text?.slice(0, 140) || "Bluesky", url };
}

const WEATHER = {
	0: "clear sky",
	1: "mostly clear",
	2: "partly cloudy",
	3: "overcast",
	45: "fog",
	48: "rime fog",
	51: "light drizzle",
	61: "rain",
	63: "rain",
	65: "heavy rain",
	71: "snow",
	80: "rain showers",
	95: "thunderstorm",
};

function weatherSummary(code) {
	return WEATHER[code] || "weather";
}

function formatResults(rows, limit = 5) {
	return rows.slice(0, limit).map((row, i) => {
		const snip = row.snippet ? `\n${row.snippet}` : "";
		return `**${i + 1}.** ${row.title}${snip}\n${row.url}`;
	}).join("\n\n");
}

module.exports = {
	minecraftName,
	minecraftRenderUrl,
	parseForex,
	parseTranslateArgs,
	classifyLink,
	mapLangSearch,
	mapWiki,
	mapRedditSearch,
	redditMedia,
	blueskyMedia,
	weatherSummary,
	formatResults,
};
