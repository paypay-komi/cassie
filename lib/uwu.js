// AI-assisted: turn text into "uwu speak". Mentions, custom emojis, timestamps,
// code spans/blocks and URLs are left untouched so pings/links still work.

const TOKEN_RE =
	/(```[\s\S]*?```|`[^`\n]*`|<a?:[A-Za-z0-9_]+:\d+>|<@[!&]?\d+>|<#[&]?\d+>|<t:\d+(?::[tTdDfFR])?>|<:\d+>|https?:\/\/[^\s<>]+)/g;

const EMOTICONS = [" uwu", " owo", " >w<", " :3", " nya~", " x3", " OwO", " UwU"];

function transformPlain(text, rng, stutter) {
	let out = text;
	out = out.replace(/\byou\b/gi, "u");
	out = out.replace(/n([aeiou])/gi, "ny$1");
	out = out.replace(/r/g, "w").replace(/R/g, "W");
	out = out.replace(/l/g, "w").replace(/L/g, "W");
	if (stutter) {
		out = out.replace(/\b([A-Za-z])([A-Za-z']{2,})/g, (match, first, rest) => {
			return rng() < 0.25 ? `${first}-${first}${rest}` : match;
		});
	}
	return out;
}

function applyEmoticon(text, rng) {
	const trimmed = text.replace(/\s+$/, "");
	if (!trimmed) return text;
	if (/(uwu|owo|:3|>w<|nya|~)\s*$/i.test(trimmed)) return text;
	const pick = EMOTICONS[Math.floor(rng() * EMOTICONS.length)] || EMOTICONS[0];
	return text + pick;
}

// Options: { stutter = true, emoticons = true, rng = Math.random }.
function uwuify(text, options = {}) {
	if (!text || typeof text !== "string") return text;
	const rng = options.rng || Math.random;
	const stutter = options.stutter !== false;
	const emoticons = options.emoticons !== false;

	const parts = text.split(TOKEN_RE);
	for (let i = 0; i < parts.length; i++) {
		if (i % 2 === 1) continue; // protected token
		parts[i] = transformPlain(parts[i], rng, stutter);
	}
	let out = parts.join("");
	if (emoticons) out = applyEmoticon(out, rng);
	return out;
}

module.exports = { uwuify, EMOTICONS, TOKEN_RE };
