const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { Collection, ApplicationFlags, ApplicationFlagsBitField, ChannelType, PermissionsBitField } = require("discord.js");
const { overwriteCommands } = require("../lib/slashDeploy");
const activity = require("../lib/music/activity");
const video = require("../lib/music/video");
const web = require("../lib/music/activityWeb");
const players = require("../lib/music/player");

function fakeClient(enabled = true) {
	return {
		application: { id: "111", flags: new ApplicationFlagsBitField(enabled ? ApplicationFlags.Embedded : 0) },
		guilds: { cache: new Collection([["222", {}]]) },
		channels: { cache: new Collection() },
		rest: {
			get: async (route) => {
				if (route.endsWith("/i-good-instance")) return { location: { kind: "gc", guild_id: "222" } };
				if (route.endsWith("/i-dm-instance")) return { location: { kind: "pc" } };
				throw Object.assign(new Error("missing"), { status: 404 });
			},
		},
	};
}

test("slash deploy keeps the Activity entry point", async () => {
	const entry = { id: "9", type: 4, name: "launch", handler: 2 };
	let body;
	const rest = { get: async () => [{ id: "1", type: 1, name: "old" }, entry], put: async (_, opts) => (body = opts.body) };
	await overwriteCommands(rest, "111", [{ name: "music" }]);
	assert.deepEqual(body, [{ name: "music" }, entry]);

	rest.get = async () => [{ id: "1", type: 1, name: "old" }];
	await overwriteCommands(rest, "111", [{ name: "music" }]);
	assert.deepEqual(body, [{ name: "music" }]);
});

test("watch button appears only when the Activity is available and the track may have video", () => {
	const rows = (msg) => msg.components[0].toJSON().components.filter((c) => c.type === 1).length;
	const yt = { source: "youtube", webpageUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
	const sc = { source: "soundcloud", webpageUrl: "https://soundcloud.com/a/b" };
	assert.equal(rows(activity.withWatchButton(fakeClient(), "x", undefined, yt)), 1);
	assert.equal(rows(activity.withWatchButton(fakeClient(false), "x", undefined, yt)), 0);
	assert.equal(rows(activity.withWatchButton(fakeClient(), "x", undefined, sc)), 0);
	assert.equal(activity.activityAvailable({ ...fakeClient(), shard: { ids: [1] } }), false);
});

test("slash play launches only when it starts playback", () => {
	const all = new PermissionsBitField(PermissionsBitField.All);
	const voice = { id: "v", type: ChannelType.GuildVoice, permissionsFor: () => all };
	const interaction = {
		client: fakeClient(),
		guildId: "222",
		guild: { members: { me: { voice: {} } } },
		member: { voice: { channel: voice } },
		memberPermissions: all,
		options: { getString: () => "never gonna give you up" },
	};
	const play = require("../commands/text/music/play");
	const watch = require("../commands/text/music/watch");
	assert.equal(play.launchActivity(interaction), true);
	assert.equal(watch.launchActivity(interaction), false);
	assert.equal(play.launchActivity({ ...interaction, options: { getString: () => "https://soundcloud.com/a/b" } }), false);
	assert.equal(play.launchActivity({ ...interaction, member: { voice: {} } }), false);

	const player = players.getOrCreatePlayer("222");
	player.queue.current = { title: "t", source: "soundcloud", webpageUrl: "https://soundcloud.com/a/b" };
	assert.equal(play.launchActivity(interaction), false);
	assert.equal(watch.launchActivity(interaction), false);
	player.queue.current = { title: "t", source: "youtube", webpageUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
	assert.equal(watch.launchActivity(interaction), true);
	player.destroy();
});

test("video format choice prefers a small progressive H.264 stream", () => {
	const f = (id, extra) => ({ format_id: id, url: `https://cdn.example/${id}`, protocol: "https", ext: "mp4", acodec: "none", vcodec: "avc1.4d401e", ...extra });
	const info = {
		formats: [
			f("sb0", { ext: "mhtml", vcodec: "none" }),
			f("140", { vcodec: "none", acodec: "mp4a" }),
			f("134", { height: 360 }),
			f("135", { height: 480 }),
			f("137", { height: 1080 }),
			f("244", { height: 480, vcodec: "vp9", ext: "webm" }),
			f("hls", { height: 480, protocol: "m3u8_native" }),
		],
	};
	assert.equal(video.pickVideoFormat(info).format_id, "135");
	assert.equal(video.pickVideoFormat({ formats: [f("140", { vcodec: "none" })] }), null);
});

test("probe ignores cover art and encoding stays capped", () => {
	const art = "Input #0, mp3\n  Stream #0:0: Audio: mp3\n  Stream #0:1: Video: mjpeg (Baseline), yuvj420p, 500x500, 90k tbr (attached pic)";
	assert.equal(video.parseProbe(art).video, false);
	const stream = video.parseProbe("Input #0, mov\n  Stream #0:0[0x1](und): Video: hevc (Main), yuv420p, 1920x1080 [SAR 1:1], 5000 kb/s, 60 fps");
	assert.equal(stream.height, 1080);
	const args = video.encodeArgs({ input: "x", stream, offset: 0, piped: false });
	assert.ok(args.includes("libx264"));
	assert.ok(args.includes("-an"));
	assert.equal(args[args.indexOf("-maxrate") + 1], "650k");
	assert.match(args[args.indexOf("-vf") + 1], /fps=24/);
});

test("activity tokens are signed and expire", () => {
	const token = web.issueToken("222", 1000);
	assert.equal(web.readToken(token, 2000), "222");
	assert.equal(web.readToken(token.replace(/^222/, "223"), 2000), null);
	assert.equal(web.readToken(token, 1000 + 7 * 3600_000), null);
	assert.equal(web.readToken("nope"), null);
});

test("activity routes require a real Discord session", async (t) => {
	const app = express();
	app.use(express.json());
	web.mountActivity(app, fakeClient());
	app.get("/", (req, res) => res.send("landing"));
	const server = app.listen(0, "127.0.0.1");
	await new Promise((r) => server.once("listening", r));
	t.after(() => server.close());
	const base = `http://127.0.0.1:${server.address().port}`;

	assert.equal(await (await fetch(base)).text(), "landing");
	const page = await (await fetch(`${base}/?frame_id=f&instance_id=i-good-instance&platform=desktop`)).text();
	assert.match(page, /content="111"/);
	assert.equal((await fetch(`${base}/music-activity/assets/hls.min.js`)).status, 200);
	assert.equal((await fetch(`${base}/music-activity/assets/index.html`)).status, 404);

	const open = (instanceId) => fetch(`${base}/music-activity/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instanceId }) });
	assert.equal((await open("../x")).status, 400);
	assert.equal((await open("i-unknown-instance")).status, 403);
	assert.equal((await open("i-dm-instance")).status, 400);
	const { token } = await (await open("i-good-instance")).json();

	assert.equal((await fetch(`${base}/music-activity/state/nope`)).status, 401);
	const state = () => fetch(`${base}/music-activity/state/${token}`).then((r) => r.json());
	assert.equal((await state()).state, "idle");

	// /music play opens the Activity before Cassie has joined voice.
	assert.equal(await activity.launch({ guildId: "222", launchActivity: async () => {} }), true);
	assert.equal((await state()).state, "loading");
	activity.finishStart("222");
	assert.equal((await state()).state, "idle");

	const player = players.getOrCreatePlayer("222");
	player.queue.current = { title: "Song", duration: 100, source: "soundcloud", webpageUrl: "https://soundcloud.com/a/b" };
	player.resource = { playbackDuration: 5000 };
	const now = await state();
	assert.equal(now.position, 5);
	assert.equal(now.state, "playing");
	assert.equal(now.track.title, "Song");
	assert.equal(now.video.status, "none");
	assert.equal((await fetch(`${base}/music-activity/media/${token}/${now.video.id}/..%2Fsecret`)).status, 404);
	player.destroy();
	assert.equal(video.sessions.size, 0);
});
