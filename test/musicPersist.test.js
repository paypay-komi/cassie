const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const storeFile = path.join(os.tmpdir(), `cassie-music-sessions-${process.pid}.json`);
process.env.MUSIC_SESSION_FILE = storeFile;
delete process.env.DATABASE_URL;

const sessionStore = require("../lib/music/sessionStore");
sessionStore.setPrisma(null);

function track(title) {
	return {
		title,
		webpageUrl: `https://example.com/${title}.mp3`,
		streamUrl: `https://example.com/${title}.mp3`,
		duration: 12,
		source: "direct",
		requestedBy: "user-1",
		direct: true,
	};
}

test.after(() => {
	fs.rmSync(storeFile, { force: true });
});

test("empty sessions are not kept", async () => {
	assert.equal(sessionStore.normalizeSession({ guildId: "g1", upcoming: [] }), null);
	await sessionStore.saveSession({
		guildId: "g1",
		voiceChannelId: "vc",
		current: track("now"),
		upcoming: [],
	});
	assert.equal((await sessionStore.loadSession("g1")).current.title, "now");
	await sessionStore.deleteSession("g1");
	assert.equal(await sessionStore.loadSession("g1"), null);
});

test("saved sessions keep current, upcoming, and playback state", async () => {
	const saved = await sessionStore.saveSession({
		guildId: "g2",
		voiceChannelId: "vc2",
		textChannelId: "tx2",
		volume: 40,
		speed: 1.5,
		loop: "queue",
		paused: true,
		position: 12.5,
		current: track("now"),
		upcoming: [track("later")],
		queueLimit: 50,
	});
	assert.equal(saved.speed, 1.5);
	const loaded = await sessionStore.loadSession("g2");
	assert.equal(loaded.current.title, "now");
	assert.equal(loaded.upcoming[0].title, "later");
	assert.equal(loaded.paused, true);
	assert.equal(loaded.position, 12.5);
	assert.equal(loaded.loop, "queue");
	assert.equal(loaded.volume, 40);
	await sessionStore.deleteSession("g2");
});

test("queue edits notify the player so the saved session stays current", () => {
	const { MusicQueue } = require("../lib/music/queue");
	const queue = new MusicQueue();
	let changes = 0;
	queue.onChange = () => {
		changes++;
	};
	queue.current = track("now");
	queue.enqueue(track("a"));
	queue.enqueue(track("b"));
	queue.move(2, 1);
	queue.remove(2);
	queue.shuffle(() => 0);
	queue.clear();
	assert.ok(changes >= 6);
});
