const test = require("node:test");
const assert = require("node:assert/strict");
const links = require("../lib/music/links");
const ytdlp = require("../lib/music/ytdlp");
const { resolveQuery, isUnavailablePlaylistEntry } = require("../lib/music/resolve");

const PLAYLIST = "https://www.youtube.com/playlist?list=PLQ2Nlsk1o9R7sW_0HDGgM5Asf76lYa-0q";
const WATCH_IN_LIST = "https://www.youtube.com/watch?v=-mm50mejioI&list=PLQ2Nlsk1o9R7sW_0HDGgM5Asf76lYa-0q";

function videoId(n) {
	return `vid${String(n).padStart(8, "0")}`;
}

test("playlist URLs expand, and a watch link with a list stays one video", () => {
	assert.deepEqual(links.youtubePlaylistRequest(PLAYLIST), {
		listId: "PLQ2Nlsk1o9R7sW_0HDGgM5Asf76lYa-0q",
		url: PLAYLIST,
		videoId: null,
	});
	assert.equal(links.youtubePlaylistRequest(WATCH_IN_LIST), null);
	assert.equal(links.youtubePlaylistRequest(`<${WATCH_IN_LIST}>`), null);
	assert.deepEqual(links.youtubePlaylistRequest(`playlist ${WATCH_IN_LIST}`), {
		listId: "PLQ2Nlsk1o9R7sW_0HDGgM5Asf76lYa-0q",
		url: PLAYLIST,
		videoId: "-mm50mejioI",
	});
	assert.equal(links.youtubePlaylistRequest("https://www.youtube.com/watch?v=-mm50mejioI"), null);
	assert.equal(links.canonicalYoutubeUrl(WATCH_IN_LIST), "https://www.youtube.com/watch?v=-mm50mejioI");
	assert.ok(links.youtubePlaylistRequest("https://music.youtube.com/playlist?list=PLQ2Nlsk1o9R7sW_0HDGgM5Asf76lYa-0q"));
});

test("unavailable playlist entries are skipped", () => {
	assert.equal(isUnavailablePlaylistEntry({ id: "abcdefghijk", title: "Song" }), false);
	assert.equal(isUnavailablePlaylistEntry({ id: "abcdefghijk", title: "[Deleted video]" }), true);
	assert.equal(isUnavailablePlaylistEntry({ id: "abcdefghijk", title: "[Private video]" }), true);
	assert.equal(isUnavailablePlaylistEntry({ id: "abcdefghijk", title: "Song", availability: "private" }), true);
	assert.equal(isUnavailablePlaylistEntry({ id: "short", title: "Song" }), true);
	assert.equal(isUnavailablePlaylistEntry(null), true);
});

test("resolving a playlist skips unavailable videos and does not look up every entry", async () => {
	const originalList = ytdlp.listPlaylist;
	const originalLookup = ytdlp.lookup;
	let lookups = 0;
	ytdlp.listPlaylist = async () => ({
		name: "First playlist",
		count: 4,
		entries: [
			{ id: videoId(1), title: "One", duration: 10 },
			{ id: videoId(2), title: "[Deleted video]" },
			{ id: videoId(3), title: "Three", duration: 12 },
			{ id: videoId(4), title: "Four", duration: 14 },
		],
	});
	ytdlp.lookup = async (url) => {
		lookups++;
		return { title: "One", webpage_url: url, duration: 10 };
	};
	try {
		const resolved = await resolveQuery(PLAYLIST, "u");
		assert.equal(resolved.collection.source, "youtube");
		assert.equal(resolved.collection.name, "First playlist");
		assert.equal(resolved.collection.unavailable, 1);
		assert.equal(resolved.tracks.length, 3);
		assert.equal(resolved.tracks[0].title, "One");
		assert.equal(resolved.tracks[1].pending.kind, "youtube");
		assert.equal(resolved.tracks[2].title, "Four");
		assert.equal(lookups, 1);
	} finally {
		ytdlp.listPlaylist = originalList;
		ytdlp.lookup = originalLookup;
	}
});

test("a large playlist listing does not resolve every video", async () => {
	const originalList = ytdlp.listPlaylist;
	const originalLookup = ytdlp.lookup;
	let lookups = 0;
	ytdlp.listPlaylist = async () => ({
		name: "Long",
		count: 200,
		entries: Array.from({ length: 200 }, (_, i) => ({ id: videoId(i), title: `Song ${i}`, duration: 30 })),
	});
	ytdlp.lookup = async (url) => {
		lookups++;
		return { title: "Song 0", webpage_url: url, duration: 30 };
	};
	try {
		const started = Date.now();
		const resolved = await resolveQuery(PLAYLIST, "u");
		assert.equal(resolved.tracks.length, 200);
		assert.equal(lookups, 1);
		assert.ok(Date.now() - started < 2000);
	} finally {
		ytdlp.listPlaylist = originalList;
		ytdlp.lookup = originalLookup;
	}
});

test("a watch link with a list still resolves as one video", async () => {
	const originalList = ytdlp.listPlaylist;
	const originalLookup = ytdlp.lookup;
	let listed = 0;
	ytdlp.listPlaylist = async () => {
		listed++;
		return { name: "Nope", count: 0, entries: [] };
	};
	ytdlp.lookup = async (url) => ({ title: "She Hates Me", webpage_url: url, duration: 217 });
	try {
		const resolved = await resolveQuery(WATCH_IN_LIST, "u");
		assert.equal(listed, 0);
		assert.equal(resolved.tracks.length, 1);
		assert.equal(resolved.collection, undefined);
		assert.equal(resolved.tracks[0].webpageUrl, "https://www.youtube.com/watch?v=-mm50mejioI");
	} finally {
		ytdlp.listPlaylist = originalList;
		ytdlp.lookup = originalLookup;
	}
});
