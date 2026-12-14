// Feed parsers that use public, keyless sources Cassie already can reach,
// plus a local daily pick. Paid or keyed networks are listed in SKIPPED.

const SUPPORTED = ["youtube", "kick", "bluesky", "reddit", "anime", "animenews", "recommend", "critter"];

const SKIPPED = {
	twitch: "Twitch needs a client id, and Cassie does not have one stored.",
	tiktok: "TikTok posts need an API Cassie does not already use.",
	tiktoklive: "TikTok live needs an API Cassie does not already use.",
	x: "X posts need a token Cassie does not store on the bot.",
	instagram: "Instagram posts need an API Cassie does not already use.",
};

const PICKS = [
	{ title: "Spy x Family", kind: "anime", url: "https://myanimelist.net/anime/50265" },
	{ title: "Frieren", kind: "anime", url: "https://myanimelist.net/anime/52991" },
	{ title: "Yotsuba&!", kind: "manga", url: "https://myanimelist.net/manga/104" },
	{ title: "Delicious in Dungeon", kind: "anime", url: "https://myanimelist.net/anime/52701" },
	{ title: "Aria", kind: "anime", url: "https://myanimelist.net/anime/477" },
	{ title: "Natsume's Book of Friends", kind: "anime", url: "https://myanimelist.net/anime/4081" },
	{ title: "Barakamon", kind: "anime", url: "https://myanimelist.net/anime/22789" },
	{ title: "Mushishi", kind: "anime", url: "https://myanimelist.net/anime/457" },
];

const CRITTER_URLS = {
	cat: "https://api.thecatapi.com/v1/images/search",
	bunny: "https://rabbit-api-two.vercel.app/api/random",
};

function tag(xml, name) {
	const match = String(xml).match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
	if (!match) return "";
	return match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

function parseYoutubeRss(xml) {
	const entries = String(xml || "").split(/<entry>/i).slice(1);
	return entries.map((entry) => {
		const id = tag(entry, "yt:videoId") || tag(entry, "id");
		const title = tag(entry, "title");
		const href = (entry.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || (id ? `https://www.youtube.com/watch?v=${id}` : "");
		const live = /<yt:liveBroadcast>\s*(?:live|upcoming)\s*<\/yt:liveBroadcast>/i.test(entry);
		let kind = "video";
		if (/\/shorts\//.test(href)) kind = "short";
		else if (live) kind = "stream";
		return { id, title, url: href, kind };
	}).filter((item) => item.id);
}

function parseReddit(body) {
	const children = body?.data?.children || [];
	return children.map((child) => {
		const post = child.data || {};
		return {
			id: post.id,
			title: post.title || "reddit post",
			url: post.permalink ? `https://www.reddit.com${post.permalink}` : post.url,
			viewers: null,
		};
	}).filter((item) => item.id);
}

function parseBluesky(body) {
	const feed = body?.feed || [];
	return feed.map((row) => {
		const post = row.post || {};
		const uri = post.uri || "";
		const id = uri.split("/").pop();
		const handle = post.author?.handle || "bsky";
		return {
			id,
			title: String(post.record?.text || "").slice(0, 180) || "bluesky post",
			url: id && handle ? `https://bsky.app/profile/${handle}/post/${id}` : "",
		};
	}).filter((item) => item.id);
}

function parseKick(body) {
	const live = body?.livestream;
	if (!live) return [];
	const id = String(live.id || live.slug || "");
	if (!id) return [];
	return [{
		id,
		title: live.session_title || live.title || "Kick live",
		url: body.slug ? `https://kick.com/${body.slug}` : "",
		viewers: Number(live.viewer_count ?? live.viewers ?? 0),
		kind: "live",
	}];
}

function parseAiring(body) {
	const media = body?.data?.Media;
	const next = media?.nextAiringEpisode;
	if (!media?.id || !next?.episode) return [];
	const title = media.title?.english || media.title?.romaji || "Anime";
	return [{
		id: `${media.id}:${next.episode}`,
		title: `${title} episode ${next.episode}`,
		url: media.siteUrl || "",
		kind: "episode",
	}];
}

function parseNewsRss(xml) {
	const items = String(xml || "").split(/<item>/i).slice(1);
	return items.map((item) => {
		const guid = tag(item, "guid") || tag(item, "link");
		return {
			id: guid,
			title: tag(item, "title"),
			url: tag(item, "link") || guid,
			kind: "news",
		};
	}).filter((item) => item.id && item.title);
}

function dailyPick(date = new Date()) {
	const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
	let hash = 0;
	for (const ch of key) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
	const pick = PICKS[hash % PICKS.length];
	return { id: key, title: `${pick.kind === "manga" ? "Manga" : "Anime"} pick: ${pick.title}`, url: pick.url, kind: "recommend" };
}

function critterUrl(target = "bunny") {
	const kind = target === "cat" ? "cat" : "bunny";
	return { kind, url: CRITTER_URLS[kind] };
}

function freshItems(items, lastId) {
	const list = (items || []).filter((item) => item?.id);
	if (!list.length) return { fresh: [], nextId: lastId || null };
	if (!lastId) return { fresh: [list[0]], nextId: String(list[0].id) };
	const idx = list.findIndex((item) => String(item.id) === String(lastId));
	if (idx === -1) return { fresh: [list[0]], nextId: String(list[0].id) };
	return { fresh: list.slice(0, idx), nextId: String(list[0].id) };
}

function renderAlert(alert, item) {
	const name = alert.displayName || alert.kind;
	const viewers = alert.showViewers && Number.isFinite(item.viewers) ? `\n👀 ${item.viewers} watching` : "";
	const kindBit = item.kind ? ` · ${item.kind}` : "";
	const text = `🥕 **${name}**${kindBit}\n${item.title || "Something new"}${viewers}${item.url ? `\n${item.url}` : ""}`;
	return {
		text,
		ping: alert.pingRoleId || null,
		avatarUrl: alert.avatarUrl || null,
		displayName: alert.displayName || null,
	};
}

function alertDue(alert, now = Date.now()) {
	const every = Math.max(5, Number(alert.everyMin) || 30) * 60 * 1000;
	if (!alert.checkedAt) return true;
	return now - new Date(alert.checkedAt).getTime() >= every;
}

module.exports = {
	SUPPORTED,
	SKIPPED,
	PICKS,
	CRITTER_URLS,
	parseYoutubeRss,
	parseReddit,
	parseBluesky,
	parseKick,
	parseAiring,
	parseNewsRss,
	dailyPick,
	critterUrl,
	freshItems,
	renderAlert,
	alertDue,
};
