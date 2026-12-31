"use strict";

const MAX_QUEUE = 100;

/**
 * Per-guild upcoming-track list. Positions are 1-based and always
 * consecutive, so removing a song does not leave a hole.
 */
class MusicQueue {
	constructor(limit = MAX_QUEUE) {
		this._current = null;
		this.tracks = [];
		this.limit = limit;
		// Player sets this so every queue edit is written to the saved session.
		this.onChange = null;
	}

	get current() {
		return this._current;
	}

	set current(track) {
		this._current = track || null;
		this._changed();
	}

	get size() {
		return this.tracks.length;
	}

	_changed() {
		if (typeof this.onChange === "function") this.onChange();
	}

	enqueue(track) {
		if (this.tracks.length >= this.limit) {
			return { error: "full" };
		}
		this.tracks.push(track);
		this._changed();
		return { position: this.tracks.length, track };
	}

	/**
	 * Remove the upcoming song at a 1-based position.
	 * Remaining songs keep their relative order and get fresh 1..n numbers.
	 */
	remove(position) {
		const index = Number(position);
		if (!Number.isInteger(index) || index < 1 || index > this.tracks.length) {
			return { error: "bad_position", length: this.tracks.length };
		}
		const [removed] = this.tracks.splice(index - 1, 1);
		this._changed();
		return { removed, position: index };
	}

	/**
	 * Move the upcoming song at `from` to `to`. Both positions are 1-based.
	 * Other songs keep their relative order and get fresh 1..n numbers.
	 */
	move(from, to) {
		const start = Number(from);
		const end = Number(to);
		if (
			!Number.isInteger(start) ||
			!Number.isInteger(end) ||
			start < 1 ||
			end < 1 ||
			start > this.tracks.length ||
			end > this.tracks.length
		) {
			return { error: "bad_position", length: this.tracks.length };
		}
		const track = this.tracks[start - 1];
		if (start === end) {
			return { track, from: start, to: end, unchanged: true };
		}
		this.tracks.splice(start - 1, 1);
		this.tracks.splice(end - 1, 0, track);
		this._changed();
		return { track, from: start, to: end };
	}

	clear() {
		const count = this.tracks.length;
		this.tracks = [];
		if (count) this._changed();
		return count;
	}

	shuffle(random = Math.random) {
		for (let i = this.tracks.length - 1; i > 0; i--) {
			const j = Math.floor(random() * (i + 1));
			[this.tracks[i], this.tracks[j]] = [this.tracks[j], this.tracks[i]];
		}
		this._changed();
		return this.tracks.length;
	}

	/**
	 * Advance to the next song.
	 * `skipped` is true when the user asked to skip, which always leaves
	 * the current track even if loop-track is on.
	 */
	advance({ loop = "off", skipped = false } = {}) {
		if (!skipped && loop === "track" && this.current) {
			return this.current;
		}

		if (loop === "queue" && this.current) {
			this.tracks.push(this.current);
		}

		// Assign through the field so advance fires one change, not two.
		this._current = this.tracks.shift() || null;
		this._changed();
		return this.current;
	}

	snapshot() {
		return {
			current: this.current,
			upcoming: this.tracks.map((track, i) => ({
				position: i + 1,
				track,
			})),
		};
	}
}

module.exports = { MusicQueue, MAX_QUEUE };
