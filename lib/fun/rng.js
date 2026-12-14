// Small seeded generator so games and hatches are testable without Math.random.
function mulberry32(seed) {
	let state = seed >>> 0;
	return function rng() {
		state |= 0;
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function hashString(value) {
	let hash = 2166136261;
	const text = String(value);
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
}

module.exports = { mulberry32, hashString };
