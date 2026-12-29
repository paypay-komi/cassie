"use strict";

// Alternate versions to avoid unless the requested song asks for them.
const VARIANTS = [
	"remix", "slowed", "reverb", "sped up", "speed up", "nightcore", "cover", "karaoke",
	"instrumental", "bass boosted", "8d", "live", "acoustic", "mashup", "clean", "1 hour",
	"reaction", "tutorial", "loop", "backing track", "backing tracks", "8 bit",
];

function normalize(text) {
	return String(text || "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/['’]/g, "")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

function tokens(text) {
	return normalize(text).split(" ").filter(Boolean);
}

function hasPhrase(haystack, phrase) {
	return ` ${haystack} `.includes(` ${phrase} `);
}

/** Drop "(feat. X)" and "- Remastered 2011" style decorations. */
function coreTitle(title) {
	const core = String(title || "")
		.replace(/\s*[([][^)\]]*[)\]]/g, "")
		.replace(/\s+-\s+.*$/, "")
		.replace(/\s+(?:feat|ft)\.?\s.*$/i, "")
		.trim();
	return core || String(title || "");
}

function coverage(wanted, found) {
	if (!wanted.length) return 0;
	return wanted.filter((token) => found.has(token)).length / wanted.length;
}

function searchQuery(song) {
	return [song.artists?.[0], coreTitle(song.title)].filter(Boolean).join(" ");
}

function displayTitle(song) {
	const artists = (song.artists || []).slice(0, 3).join(", ");
	return artists ? `${song.title} · ${artists}` : song.title;
}

/** Score how well a search result matches a known song. Null means reject. */
function scoreCandidate(song, candidate) {
	const title = normalize(candidate.title);
	const uploader = normalize(candidate.uploader);
	const titleTokens = new Set(title.split(" "));
	const allTokens = new Set([...titleTokens, ...uploader.split(" ")]);

	const wanted = tokens(coreTitle(song.title));
	const titleScore = coverage(wanted, titleTokens);
	if (titleScore < 0.75) return null;

	const artists = (song.artists || []).map(tokens).filter((list) => list.length);
	const artistScore = artists.length ? Math.max(...artists.map((list) => coverage(list, allTokens))) : 1;

	let durationScore = 0;
	if (song.duration && candidate.duration) {
		const diff = Math.abs(song.duration - candidate.duration);
		if (diff > Math.max(30, song.duration * 0.2)) return null;
		durationScore = diff <= 5 ? 3 : diff <= 15 ? 2 : 0.5;
	}

	// Without the artist, only an exact title and length is trustworthy.
	if (artistScore < 0.5 && !(titleScore === 1 && durationScore >= 3)) return null;

	const original = normalize(song.title);
	let penalty = 0;
	for (const variant of VARIANTS) {
		const found = hasPhrase(title, variant) || (variant.startsWith("backing") && hasPhrase(uploader, variant));
		if (found && !hasPhrase(original, variant)) penalty += 3;
	}
	if (penalty >= 3 && durationScore < 2) return null;

	return titleScore * 4 + artistScore * 4 + durationScore - penalty;
}

function rankCandidates(song, candidates) {
	return candidates
		.map((candidate, index) => ({ candidate, index, score: scoreCandidate(song, candidate) }))
		.filter((item) => item.score != null && item.score > 4)
		.sort((a, b) => b.score - a.score || a.index - b.index)
		.map((item) => item.candidate);
}

module.exports = { searchQuery, displayTitle, scoreCandidate, rankCandidates, coreTitle };
