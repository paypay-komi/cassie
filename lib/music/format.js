"use strict";

const { formatSpeed } = require("./tempo");

function formatDuration(seconds) {
	if (!Number.isFinite(seconds) || seconds < 0) return "live";
	const total = Math.round(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	if (h > 0) {
		return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
	}
	return `${m}:${String(s).padStart(2, "0")}`;
}

function trackLine(track, position) {
	const duration = track.duration != null ? ` \`${formatDuration(track.duration)}\`` : "";
	const prefix = position != null ? `**${position}.** ` : "";
	const requester = track.requestedBy ? ` · <@${track.requestedBy}>` : "";
	return `${prefix}[${track.title}](${track.webpageUrl})${duration}${requester}`;
}

function formatQueue(player, { limit = 10 } = {}) {
	const snap = player.queue.snapshot();
	const lines = [];

	if (snap.current) {
		const state = player.paused ? "Paused" : "Now playing";
		lines.push(`**${state}**`);
		lines.push(trackLine(snap.current));
	} else {
		lines.push("Nothing is playing.");
	}

	lines.push("");
	if (!snap.upcoming.length) {
		lines.push("The queue is empty.");
	} else {
		lines.push(`**Queue** · ${snap.upcoming.length} song${snap.upcoming.length === 1 ? "" : "s"}`);
		for (const item of snap.upcoming.slice(0, limit)) {
			lines.push(trackLine(item.track, item.position));
		}
		if (snap.upcoming.length > limit) {
			lines.push(`…and ${snap.upcoming.length - limit} more`);
		}
	}

	lines.push("");
	lines.push(
		`Loop: **${player.loop}** · Volume: **${player.volume}%** · Speed: **${formatSpeed(player.speed || 1)}**`,
	);
	return lines.join("\n");
}

function formatNowPlaying(player) {
	const current = player.queue.current;
	if (!current) return "Nothing is playing.";
	const state = player.paused ? "Paused" : "Now playing";
	return [
		`**${state}**`,
		trackLine(current),
		`Loop: **${player.loop}** · Volume: **${player.volume}%** · Speed: **${formatSpeed(player.speed || 1)}** · Up next: **${player.queue.size}**`,
	].join("\n");
}

module.exports = { formatDuration, trackLine, formatQueue, formatNowPlaying };
