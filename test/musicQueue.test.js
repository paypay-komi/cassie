const test = require("node:test");
const assert = require("node:assert/strict");
const { MusicQueue } = require("../lib/music/queue");
const { validSpeed, atempoChain } = require("../lib/music/tempo");
const { isHttpUrl, looksLikeDirectMedia, isYoutubeUrl } = require("../lib/music/resolve");
const { formatQueue } = require("../lib/music/format");
const reloadTextCommands = require("../startup-lib/reloadTextcommands");

function track(title) {
	return { title, webpageUrl: `https://example.com/${title}.mp3`, duration: 12 };
}

test("removing a queued song keeps later positions consecutive", () => {
	const queue = new MusicQueue();
	queue.enqueue(track("a"));
	queue.enqueue(track("b"));
	queue.enqueue(track("c"));

	const removed = queue.remove(2);
	assert.equal(removed.removed.title, "b");
	assert.deepEqual(
		queue.snapshot().upcoming.map((item) => [item.position, item.track.title]),
		[
			[1, "a"],
			[2, "c"],
		],
	);
});

test("bad remove positions are rejected", () => {
	const queue = new MusicQueue();
	queue.enqueue(track("a"));
	assert.equal(queue.remove(0).error, "bad_position");
	assert.equal(queue.remove(2).error, "bad_position");
	assert.equal(queue.remove(1.5).error, "bad_position");
	assert.equal(queue.size, 1);
});

test("reorder moves a queued song and keeps positions consecutive", () => {
	const queue = new MusicQueue();
	queue.enqueue(track("a"));
	queue.enqueue(track("b"));
	queue.enqueue(track("c"));

	const moved = queue.move(3, 1);
	assert.equal(moved.track.title, "c");
	assert.deepEqual(
		queue.snapshot().upcoming.map((item) => [item.position, item.track.title]),
		[
			[1, "c"],
			[2, "a"],
			[3, "b"],
		],
	);
});

test("bad reorder positions are rejected", () => {
	const queue = new MusicQueue();
	queue.enqueue(track("a"));
	queue.enqueue(track("b"));
	assert.equal(queue.move(0, 1).error, "bad_position");
	assert.equal(queue.move(1, 3).error, "bad_position");
	assert.equal(queue.move(1.5, 1).error, "bad_position");
	assert.deepEqual(
		queue.snapshot().upcoming.map((item) => item.track.title),
		["a", "b"],
	);
});

test("skip leaves a looping track and queue loop wraps", () => {
	const queue = new MusicQueue();
	queue.current = track("now");
	queue.enqueue(track("next"));

	const replay = queue.advance({ loop: "track", skipped: false });
	assert.equal(replay.title, "now");

	const skipped = queue.advance({ loop: "track", skipped: true });
	assert.equal(skipped.title, "next");

	queue.current = track("last");
	const wrapped = queue.advance({ loop: "queue", skipped: true });
	assert.equal(wrapped.title, "last");
});

test("speed accepts any finite value above 0 and chains atempo filters", () => {
	assert.equal(validSpeed(1), true);
	assert.equal(validSpeed(0.1), true);
	assert.equal(validSpeed(4), true);
	assert.equal(validSpeed(1000), true);
	assert.equal(validSpeed(0), false);
	assert.equal(validSpeed(-1), false);
	assert.equal(validSpeed(NaN), false);
	assert.equal(validSpeed(Infinity), false);
	assert.equal(atempoChain(1.5), "atempo=1.5");
	assert.equal(atempoChain(4), "atempo=4");
	assert.equal(atempoChain(0.25), "atempo=0.5,atempo=0.5");
	assert.equal(atempoChain(250), "atempo=100.0,atempo=2.5");
});

test("direct audio urls are recognized", () => {
	assert.equal(isHttpUrl("https://cdn.example/song.mp3"), true);
	assert.equal(looksLikeDirectMedia("https://cdn.example/song.mp3"), true);
	assert.equal(isYoutubeUrl("https://youtu.be/dQw4w9wgGcQ"), true);
	assert.equal(isHttpUrl("never gonna"), false);
});

test("queue listing shows now playing and numbered upcoming songs", () => {
	const player = {
		paused: false,
		loop: "off",
		volume: 80,
		queue: new MusicQueue(),
	};
	player.queue.current = track("now");
	player.queue.enqueue(track("later"));
	const text = formatQueue(player);
	assert.match(text, /Now playing/);
	assert.match(text, /\*\*1\.\*\*/);
	assert.match(text, /later/);
});

test("music commands load under the music router", () => {
	const client = {};
	const result = reloadTextCommands(client);
	const unexpected = result.failed.filter((file) => !/botowner\.js$|reloadtextcommands\.js$/.test(file));
	assert.deepEqual(unexpected, [], unexpected.join("\n"));
	const music = client.textCommands.get("music");
	assert.ok(music, "missing music");
	assert.equal(client.textAliases.get("play"), "music");
	assert.equal(client.textAliases.get("m"), "music");
	for (const sub of [
		"play",
		"queue",
		"nowplaying",
		"skip",
		"pause",
		"resume",
		"stop",
		"clear",
		"remove",
		"shuffle",
		"reorder",
		"loop",
		"volume",
		"speed",
		"watch",
	]) {
		assert.ok(music.subcommands[sub], `music ${sub}`);
	}
	assert.ok(client.textCommands.has("skip"), "action skip gif must stay top-level");
	assert.equal(client.textCommands.get("skip").category.name, "Actions");
});
