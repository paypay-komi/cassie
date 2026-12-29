const test = require("node:test");
const assert = require("node:assert/strict");
const links = require("../lib/music/links");
const { parseEmbedPage, fetchSpotify } = require("../lib/music/spotify");
const { rankCandidates, searchQuery } = require("../lib/music/match");
const { resolveQuery } = require("../lib/music/resolve");

const TRACK = "https://open.spotify.com/track/4sP9P3sGwmCXLLkxcqLXlM";

function embedPage(entity) {
	const data = { props: { pageProps: { state: { data: { entity } } } } };
	return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
}

test("links are unwrapped from Discord formatting", () => {
	for (const input of [TRACK, `<${TRACK}>`, `||${TRACK}||`, `[song name](${TRACK})`, TRACK.slice(8), "spotify:track:4sP9P3sGwmCXLLkxcqLXlM"]) {
		assert.equal(links.parseLink(input)?.url, TRACK, input);
	}
	assert.equal(links.parseLink("never gonna give you up"), null);
	assert.ok(links.parseLink("file:///etc/passwd").unsupported);
});

test("Spotify and YouTube link shapes are recognized", () => {
	assert.deepEqual(links.parseSpotifyUrl("https://open.spotify.com/intl-de/album/4LH4d3cOWNNsVw41Gqt2kv?si=x"), {
		kind: "album",
		id: "4LH4d3cOWNNsVw41Gqt2kv",
	});
	assert.equal(links.parseSpotifyUrl("https://open.spotify.com/artist/62F9BiUmjqeXbBztCwiX1U").unsupported, true);
	for (const url of [
		"https://youtu.be/I6lkIxNcNXs?si=abc",
		"https://music.youtube.com/watch?v=I6lkIxNcNXs&list=RDAMVM",
		"https://www.youtube.com/shorts/I6lkIxNcNXs",
	]) {
		assert.equal(links.canonicalYoutubeUrl(url), "https://www.youtube.com/watch?v=I6lkIxNcNXs");
	}
	assert.equal(links.isYoutubeUrl("https://notyoutube.com/watch?v=I6lkIxNcNXs"), false);
	assert.equal(links.isSoundcloudUrl("https://on.soundcloud.com/abc"), true);
});

test("Spotify embed pages yield title and artist", async () => {
	const track = parseEmbedPage(
		embedPage({ type: "track", id: "4sP9P3sGwmCXLLkxcqLXlM", title: "GET OUT OF MY YARD", artists: [{ name: "Lil Darkie" }], duration: 220660 }),
	);
	assert.deepEqual(track.songs[0], { title: "GET OUT OF MY YARD", artists: ["Lil Darkie"], duration: 221, url: TRACK });

	const html = embedPage({
		type: "playlist",
		name: "Mix",
		trackList: [{ uri: "spotify:track:3h5T5JypYU7huFiVYhv1dr", title: "BbY WOW", subtitle: "KAROL G, Judeline", duration: 225834 }],
	});
	const playlist = await fetchSpotify("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", async () => new Response(html));
	assert.deepEqual(playlist.songs[0].artists, ["KAROL G", "Judeline"]);

	await assert.rejects(fetchSpotify(TRACK, async () => new Response("<html></html>")), { code: "not_found" });
});

test("matching prefers the original upload", () => {
	const song = { title: "GET OUT OF MY YARD", artists: ["Lil Darkie"], duration: 221 };
	assert.equal(searchQuery(song), "Lil Darkie GET OUT OF MY YARD");
	const ranked = rankCandidates(song, [
		{ title: "GET OUT OF MY YARD Bass Boosted", uploader: "someone", duration: 221 },
		{ title: "Get out of My Yard", uploader: "Paul Gilbert", duration: 30 },
		{ title: "GET OUT OF MY YARD (PROD. WENDIGO)", uploader: "Lil Darkie", duration: 221 },
	]);
	assert.equal(ranked[0].uploader, "Lil Darkie");
	assert.equal(ranked.some((c) => c.uploader === "Paul Gilbert"), false);
});

test("unsupported links get a clear error", async () => {
	for (const url of ["https://music.apple.com/us/album/x/1", "http://127.0.0.1/song.mp3", "ftp://example.com/song.mp3"]) {
		await assert.rejects(resolveQuery(url, "u"), (err) => err.code === "unsupported" && Boolean(err.detail));
	}
});

test("volume accepts boosts above 100 and rejects invalid values", () => {
	const { getOrCreatePlayer } = require("../lib/music/player");
	const player = getOrCreatePlayer("volume-test");
	let applied = null;
	player.resource = { volume: { setVolume: (value) => (applied = value) } };
	assert.equal(player.setVolume(100), true);
	assert.equal(applied, 1);
	assert.equal(player.setVolume(2000), true);
	assert.equal(applied, 20);
	for (const bad of [NaN, Infinity, -Infinity, -1, "50"]) assert.equal(player.setVolume(bad), false);
	assert.equal(player.volume, 2000);
	assert.equal(player.setVolume(1.5), true);
	assert.equal(player.setVolume(Number.MAX_VALUE), true);
	assert.ok(Number.isFinite(applied));
	player.destroy();
});

test("links survive formatting and trailing punctuation", () => {
	for (const input of [`${TRACK}.`, `${TRACK},`, `(${TRACK})`, `**${TRACK}**`, `“${TRACK}”`, `<${TRACK}>.`, `play ${TRACK}!`, `~~${TRACK}~~`]) {
		assert.equal(links.parseLink(input)?.url, TRACK, input);
	}
	assert.equal(links.parseLink("https://youtu.be/abcdefghij_").url, "https://youtu.be/abcdefghij_");
	assert.equal(links.parseSpotifyUrl("https://open.spotify.com/track/abc").invalid, true);
});

test("matching keeps to the requested version", () => {
	const song = { title: "Song", artists: ["Band"], duration: 200 };
	assert.deepEqual(rankCandidates(song, [{ title: "Song (Remix)", uploader: "Band", duration: 200 }]), []);
	assert.equal(rankCandidates(song, [{ title: "Song (Radio Edit)", uploader: "Band", duration: 200 }]).length, 1);
	const remix = { ...song, title: "Song - Remix" };
	assert.equal(searchQuery(remix), "Band Song remix");
	const ranked = rankCandidates(remix, [
		{ title: "Song", uploader: "Band", duration: 200 },
		{ title: "Song (Remix)", uploader: "Band", duration: 200 },
	]);
	assert.deepEqual(ranked.map((c) => c.title), ["Song (Remix)"]);
});

test("only host-wide YouTube refusals count as a block", () => {
	const { isYoutubeBlock } = require("../lib/music/resolve");
	assert.equal(isYoutubeBlock(new Error("[youtube] Sign in to confirm you’re not a bot")), true);
	assert.equal(isYoutubeBlock(new Error("[youtube] Sign in to confirm your age")), false);
	assert.equal(isYoutubeBlock(new Error("yt-dlp timed out")), false);
});

test("repeated failures stop the queue and loading holds the idle timer", async () => {
	const { getOrCreatePlayer } = require("../lib/music/player");
	const player = getOrCreatePlayer("failure-test");
	const said = [];
	player.announce = (text) => said.push(text);
	player.playCurrent = async () => true;
	player.queue.current = { title: "a" };
	for (let i = 0; i < 10; i++) player.queue.enqueue({ title: `t${i}` });
	for (let i = 0; i < 5; i++) await player.onTrackEnd({ failed: true });
	assert.equal(player.queue.current, null);
	assert.equal(player.queue.size, 0);
	assert.match(said.at(-1), /cleared the queue/);

	player.beginLoading();
	assert.equal(player.idleTimer, null);
	player.scheduleIdleLeave();
	assert.equal(player.idleTimer, null);
	player.endLoading();
	assert.ok(player.idleTimer);
	player.destroy();
});
