import { DiscordSDK } from "./discord-sdk.min.mjs";

const $ = (id) => document.getElementById(id);
const screen = $("screen");
const video = $("video");
const POLL_MS = 1000;
// Seek for large gaps and nudge the speed for small ones.
const SEEK_AT = 0.8;
const NUDGE_AT = 0.12;

let sdk = null;
let token = null;
let state = null;
let stateAt = 0;
let hls = null;
let loadedId = null;
let failedId = null;
let blocked = false;
let failures = 0;
let hinted = false;
let autoRetried = null;

function hint() {
	if (hinted) return;
	hinted = true;
	$("hint").hidden = false;
	setTimeout(() => { $("hint").hidden = true; }, 7000);
}

async function retryVideo() {
	failedId = null;
	unload();
	showCard("Loading video…", state?.track?.title || "", { spin: true });
	await fetch(`/music-activity/retry/${token}`, { method: "POST" }).catch(() => {});
}

let brokenArt = null;
function showCard(title, text = "", { spin = false, art = null, action = null, note = false } = {}) {
	if (art === brokenArt) art = null;
	$("note").hidden = !note || Boolean(art);
	screen.dataset.mode = "message";
	$("card-title").textContent = title;
	$("card-text").textContent = text;
	$("compact-title").textContent = state?.track?.title || text;
	$("spinner").hidden = !spin;
	const img = $("art");
	img.hidden = !art;
	if (art && img.getAttribute("src") !== art) img.src = art;
	if (!art) img.removeAttribute("src");
	$("backdrop").style.backgroundImage = art ? `url("${art}")` : "";
	const button = $("action");
	button.hidden = !action;
	if (action) {
		button.textContent = action.label;
		button.onclick = action.run;
	}
}

$("art").addEventListener("error", () => {
	brokenArt = $("art").getAttribute("src");
	render();
});

function clock(seconds) {
	const total = Math.max(0, Math.floor(seconds));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = String(total % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Where Cassie's audio is right now, in seconds. */
function audioPosition() {
	if (!state?.track) return 0;
	const elapsed = state.state === "playing" ? (performance.now() - stateAt) / 1000 : 0;
	return state.position + elapsed * (state.speed || 1);
}

function target() {
	return Math.max(0, audioPosition() - (state.video.offset || 0));
}

function unload() {
	if (hls) hls.destroy();
	hls = null;
	loadedId = null;
	blocked = false;
	video.removeAttribute("src");
	video.load();
	video.playbackRate = state?.speed || 1;
}

function load(picture) {
	unload();
	loadedId = picture.id;
	const id = picture.id;
	const fail = () => {
		if (loadedId !== id) return;
		// Reload once before giving up on this video.
		if (autoRetried !== id) {
			autoRetried = id;
			unload();
			return;
		}
		failedId = id;
		unload();
		render();
	};
	const Hls = window.Hls;
	if (Hls?.isSupported()) {
		hls = new Hls({
			enableWorker: false,
			startPosition: target(),
			maxBufferLength: 12,
			maxMaxBufferLength: 20,
			backBufferLength: 10,
			liveDurationInfinity: false,
		});
		let recovered = false;
		hls.on(Hls.Events.ERROR, (_, data) => {
			if (!data.fatal) return;
			if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
				recovered = true;
				hls.recoverMediaError();
				return;
			}
			fail();
		});
		hls.loadSource(picture.url);
		hls.attachMedia(video);
	} else if (video.canPlayType("application/vnd.apple.mpegurl")) {
		video.src = picture.url;
		video.addEventListener("error", fail, { once: true });
	} else {
		fail();
	}
}

function play() {
	if (!video.paused || blocked) return;
	video.play().catch((err) => {
		if (err?.name === "NotAllowedError") {
			blocked = true;
			render();
		}
	});
}

function seekable(time) {
	const ranges = video.seekable;
	for (let i = 0; i < ranges.length; i++) {
		if (time >= ranges.start(i) && time <= ranges.end(i) + 0.25) return true;
	}
	return false;
}

function sync() {
	if (!loadedId || !state?.track || video.readyState < 1) return;
	const want = target();
	const gap = video.currentTime - want;
	if (state.state !== "playing") {
		video.pause();
		if (Math.abs(gap) > 0.25 && seekable(want)) video.currentTime = want;
		return;
	}
	if (Math.abs(gap) > SEEK_AT) {
		if (seekable(want) && !video.seeking) {
			video.currentTime = want;
			video.playbackRate = state.speed || 1;
		}
	} else if (Math.abs(gap) > NUDGE_AT) {
		const speed = state.speed || 1;
		video.playbackRate = gap > 0 ? speed * 0.95 : speed * 1.05;
	} else {
		video.playbackRate = state.speed || 1;
	}
	play();
}

function render() {
	if (!state) return;
	const track = state.track;
	$("bar").hidden = !track;
	$("badge").hidden = state.state !== "paused";
	if (!track || state.video?.status !== "ready") $("hint").hidden = true;
	if (!track) {
		if (loadedId) unload();
		if (state.state === "loading") showCard("Loading your track…", "", { spin: true });
		else if (state.error) showCard("Couldn't play that track", state.error);
		else showCard("Nothing is playing", "Join a voice channel and use /music play to start a song.");
		return;
	}
	$("title").textContent = track.title;
	const next = state.next[0];
	const repeat = state.loop === "track";
	$("sub").textContent = repeat ? "Repeating this song" : next ? `Up next: ${next.title}` : "Nothing else in the queue";
	$("more").textContent = !repeat && state.queued > 1 ? ` · ${state.queued - 1} more` : "";
	const audio = state.state === "paused" ? "Playback is paused." : state.state === "loading" ? "" : "Audio is playing in voice.";
	const retry = { label: "Try again", run: retryVideo };

	const picture = state.video;
	if (picture.status !== "ready" || picture.id === failedId) {
		if (loadedId) unload();
		const art = track.artwork;
		if (picture.id && picture.id === failedId) showCard("Video couldn't play", audio, { art, note: true, action: retry });
		else if (picture.status === "loading") showCard("Loading video…", track.title, { spin: true, art });
		else if (picture.status === "none") showCard("No video for this track", `${picture.reason} ${audio}`.trim(), { art, note: true });
		else showCard("Video unavailable", `${picture.reason || ""} ${audio}`.trim(), { art, note: true, action: retry });
		return;
	}
	if (picture.id !== loadedId) load(picture);
	if (!loadedId) return;
	if (blocked) {
		showCard("Tap to start the video", "", { action: { label: "Play video", run: () => { blocked = false; play(); render(); } } });
		return;
	}
	if (video.readyState < 2) {
		showCard("Loading video…", track.title, { spin: true, art: track.artwork });
		return;
	}
	screen.dataset.mode = "video";
	hint();
}

function tick() {
	if (state?.track) {
		const position = audioPosition();
		const duration = state.track.duration;
		$("time").textContent = duration ? `${clock(Math.min(position, duration))} / ${clock(duration)}` : clock(position);
		$("progress").parentElement.hidden = !duration;
		$("progress").style.width = duration ? `${Math.min(100, (position / duration) * 100)}%` : "0";
	}
	sync();
}

video.addEventListener("loadeddata", () => { sync(); render(); });
video.addEventListener("playing", render);

async function openSession() {
	for (let attempt = 0; ; attempt++) {
		const res = await fetch("/music-activity/session", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ instanceId: sdk.instanceId }),
		});
		const body = await res.json().catch(() => ({}));
		if (res.ok && body.token) {
			token = body.token;
			return;
		}
		// Discord can take a moment to register a new session.
		if (res.status === 403 && attempt < 3) {
			await new Promise((r) => setTimeout(r, 1000));
			continue;
		}
		throw new Error(body.error || "Couldn't reach Cassie.");
	}
}

async function poll() {
	try {
		const sent = performance.now();
		const res = await fetch(`/music-activity/state/${token}`, { cache: "no-store" });
		if (res.status === 401) {
			await openSession();
			unload();
			return setTimeout(poll, 0);
		}
		if (!res.ok) throw new Error(String(res.status));
		const next = await res.json();
		const now = performance.now();
		stateAt = now - (now - sent) / 2;
		state = next;
		failures = 0;
		render();
		tick();
	} catch {
		failures++;
		if (failures === 5) {
			state = null;
			unload();
			$("bar").hidden = true;
			$("badge").hidden = true;
			showCard("Reconnecting to Cassie…", "", { spin: true });
		}
	}
	setTimeout(poll, failures ? Math.min(5000, POLL_MS * failures) : POLL_MS);
}

async function start() {
	const params = new URLSearchParams(location.search);
	if (!params.get("frame_id") || !params.get("instance_id")) {
		showCard("Open this in Discord", "Use /music watch in a server where Cassie is playing.");
		return;
	}
	showCard("Connecting to Cassie…", "", { spin: true });
	try {
		const clientId = document.querySelector('meta[name="cassie-client-id"]').content;
		sdk ||= new DiscordSDK(clientId, { disableConsoleLogOverride: true });
		await Promise.race([
			sdk.ready(),
			new Promise((_, reject) => setTimeout(() => reject(new Error("Discord didn't respond.")), 15000)),
		]);
		await openSession();
		poll();
	} catch (err) {
		showCard("Couldn't open the video", err.message, { action: { label: "Try again", run: start } });
	}
}

setInterval(tick, 250);
start();
