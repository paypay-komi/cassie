/**
 * Compute Levenshtein distance (edit distance) between two strings
 */
function levenshtein(a, b) {
	const dp = Array(b.length + 1)
		.fill()
		.map(() => Array(a.length + 1).fill(0));

	for (let i = 0; i <= b.length; i++) dp[i][0] = i;
	for (let j = 0; j <= a.length; j++) dp[0][j] = j;

	for (let i = 1; i <= b.length; i++) {
		for (let j = 1; j <= a.length; j++) {
			if (b[i - 1] === a[j - 1]) dp[i][j] = dp[i - 1][j - 1];
			else
				dp[i][j] =
					1 + Math.min(dp[i - 1][j - 1], dp[i][j - 1], dp[i - 1][j]);
		}
	}
	return dp[b.length][a.length];
}

/**
 * Levenshtein distance that also counts a swapped pair of letters as one edit.
 * `pign` is one transposition away from `ping`.
 */
function damerauLevenshtein(a, b) {
	a = String(a);
	b = String(b);
	const dp = Array(b.length + 1)
		.fill()
		.map(() => Array(a.length + 1).fill(0));

	for (let i = 0; i <= b.length; i++) dp[i][0] = i;
	for (let j = 0; j <= a.length; j++) dp[0][j] = j;

	for (let i = 1; i <= b.length; i++) {
		for (let j = 1; j <= a.length; j++) {
			const cost = b[i - 1] === a[j - 1] ? 0 : 1;
			dp[i][j] = Math.min(
				dp[i - 1][j] + 1,
				dp[i][j - 1] + 1,
				dp[i - 1][j - 1] + cost,
			);
			if (
				i > 1 &&
				j > 1 &&
				b[i - 1] === a[j - 2] &&
				b[i - 2] === a[j - 1]
			) {
				dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
			}
		}
	}
	return dp[b.length][a.length];
}

function commonPrefixLength(a, b) {
	const left = String(a);
	const right = String(b);
	let i = 0;
	while (i < left.length && i < right.length && left[i] === right[i]) i++;
	return i;
}

function isSubsequence(small, big) {
	const needle = String(small);
	const hay = String(big);
	let i = 0;
	for (const ch of hay) {
		if (ch === needle[i]) i++;
		if (i === needle.length) return true;
	}
	return needle.length === 0;
}

/**
 * Flatten command tree to all possible paths including aliases.
 * Parent commands are included so a misspelled group name can still be suggested.
 */
function flattenCommandTree(cmd, parents = []) {
	const paths = [];
	const names = [cmd.name, ...(cmd.aliases || [])];

	for (const name of names) {
		const newParents = [...parents, name];
		paths.push({ path: newParents.join(" "), command: cmd });

		if (!cmd.subcommands || Object.keys(cmd.subcommands).length === 0) {
			continue;
		}

		for (const sub of Object.values(cmd.subcommands)) {
			if (sub.parentRef === cmd) {
				paths.push(...flattenCommandTree(sub, newParents));
			}
		}
	}

	return paths;
}

/**
 * Direct child labels used when deciding whether a token is a misspelled subcommand.
 */
function directSubcommandLabels(command) {
	const labels = [];
	const seen = new Set();
	for (const sub of Object.values(command?.subcommands || {})) {
		if (sub.parentRef && sub.parentRef !== command) continue;
		if (seen.has(sub)) continue;
		seen.add(sub);
		labels.push(sub.name, ...(sub.aliases || []));
	}
	return labels.filter(Boolean).map((label) => String(label).toLowerCase());
}

/**
 * True when `token` looks like a typo of a sibling subcommand rather than a query.
 * Short tokens and one-letter aliases stay queries so `c.music never gonna` still plays.
 */
function looksLikeMisspelledSubcommand(token, command) {
	const input = String(token || "").toLowerCase();
	if (input.length < 3) return false;

	let best = Infinity;
	for (const label of directSubcommandLabels(command)) {
		if (label.length < 3) continue;
		const dist = damerauLevenshtein(input, label);
		if (dist < best) best = dist;
	}

	if (best === 0 || best === Infinity) return false;
	const maxDist = input.length <= 4 ? 1 : 2;
	return best <= maxDist;
}

/**
 * Distance from user input to a command path, also checking the last word.
 * Alias paths are already flattened, so the path itself is enough.
 */
function distanceToCommand(input, path) {
	const needle = String(input || "").toLowerCase();
	const compactNeedle = needle.replace(/\s+/g, "");
	const full = String(path || "").toLowerCase();
	const last = full.split(" ").pop();
	const extraWords = full.split(" ").length - 1;
	// A last-word match on a nested path is slightly weaker than a whole-command
	// match, so `pign` suggests `ping` rather than `alertfeed ping`.
	return Math.min(
		damerauLevenshtein(needle, full),
		damerauLevenshtein(compactNeedle, full.replace(/\s+/g, "")),
		damerauLevenshtein(needle, last) + extraWords,
	);
}

/**
 * Find the closest command path to a user input
 * @param {string} input - user input string
 * @param {Map<string, object>} textCommands - client.textCommands
 */
function didYouMean(input, textCommands) {
	const allPaths = [];

	for (const cmd of textCommands.values()) {
		allPaths.push(...flattenCommandTree(cmd));
	}

	let best = null;
	let minDistance = Infinity;
	let bestPrefix = -1;
	let bestSubseq = -1;
	let bestPathLength = Infinity;
	const needle = String(input || "").toLowerCase();

	for (const { path } of allPaths) {
		const distance = distanceToCommand(input, path);
		const last = path.toLowerCase().split(" ").pop();
		const prefix = Math.max(
			commonPrefixLength(needle, path.toLowerCase()),
			commonPrefixLength(needle, last),
		);
		const subseq =
			isSubsequence(needle, path.toLowerCase()) || isSubsequence(needle, last)
				? 1
				: 0;
		if (
			distance < minDistance ||
			(distance === minDistance && subseq > bestSubseq) ||
			(distance === minDistance &&
				subseq === bestSubseq &&
				prefix > bestPrefix) ||
			(distance === minDistance &&
				subseq === bestSubseq &&
				prefix === bestPrefix &&
				path.length < bestPathLength)
		) {
			minDistance = distance;
			bestSubseq = subseq;
			bestPrefix = prefix;
			bestPathLength = path.length;
			best = path;
		}
	}

	return best;
}

module.exports = didYouMean;
module.exports.levenshtein = levenshtein;
module.exports.damerauLevenshtein = damerauLevenshtein;
module.exports.looksLikeMisspelledSubcommand = looksLikeMisspelledSubcommand;
module.exports.directSubcommandLabels = directSubcommandLabels;
