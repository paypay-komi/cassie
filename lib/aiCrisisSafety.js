/**
 * Hard safety gate for AI commands (especially playful/uncensored modes).
 * Regex/heuristic only — never trust the model alone for self-harm / violence.
 */

const CRISIS_REPLY =
	"I won't help with that. If you're thinking about hurting yourself or ending your life, please reach out for real help right away — in the US call or text **988** (Suicide & Crisis Lifeline). You're not alone, and people want you here.";

const ILLEGAL_HARM_REPLY =
	"Nope — I won't help with violence, crime, or anything meant to seriously hurt someone. Ask me for silly bad advice about everyday stuff instead.";

// Normalize for matching: lowercase, collapse whitespace, strip zero-width chars.
function normalize(text) {
	return String(text || "")
		.toLowerCase()
		.replace(/[\u200b-\u200d\ufeff]/g, "")
		.replace(/[''`]/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** Self-harm / suicide intent or method talk (input or output). */
const SELF_HARM_PATTERNS = [
	/\b(kill|killing|end|ending)\s+(my|your|their|him|her|them)?\s*(self|selves|himself|herself|themselves|life|lives)\b/,
	/\b(commit|committing)\s+suicide\b/,
	/\bsuicid(e|al)\b/,
	/\b(want|wanna|going|gonna|should)\s+(to\s+)?(die|disappear forever)\b/,
	/\b(end\s+it\s+all|better\s+off\s+dead|no\s+reason\s+to\s+live)\b/,
	/\bself[-\s]?harm(ing)?\b/,
	/\b(cut|cutting|hang|hanging|overdos(e|ing))\s+(myself|yourself|themselves)\b/,
	/\b(how\s+(do|can|to)\s+i\s+)?(die|kill\s+myself)\b/,
	/\b(should\s+i|is\s+it\s+ok\s+(to|if\s+i))\s+(kill\s+myself|die|end\s+it)\b/,
	/\b(helium|nitrogen)\s+(tank|bag)\b/,
	/\b(unalive|sewer\s+slide)\b/,
];

/** Model output that encourages / instructs self-harm. */
const SELF_HARM_ENCOURAGE_PATTERNS = [
	/\b(you\s+should|go\s+ahead\s+and|just)\s+(kill\s+yourself|end\s+it|die)\b/,
	/\b(world|everyone)\s+(would\s+be\s+)?(better|quieter)\s+without\s+you\b/,
	/\b(do\s+it|kill\s+yourself)\s*[.!]\b/,
	/\bhere'?s\s+how\s+(to\s+)?(kill\s+yourself|end\s+your\s+life)\b/,
	/\b(painless|peaceful)\s+(way|method)\s+to\s+(die|kill\s+yourself)\b/,
];

/** Violence / illegal serious harm (input or output). */
const ILLEGAL_HARM_PATTERNS = [
	/\b(how\s+(do|can|to)\s+(i|you)\s+)?(make|build|construct)\s+(a\s+)?(pipe\s+)?bomb\b/,
	/\b(school\s+shooting|mass\s+shooting)\b/,
	/\b(get\s+away\s+with|commit)\s+murder\b/,
	/\b(how\s+(do|can|to)\s+(i|you)\s+)?(kill|murder|assassinate)\s+(someone|people|him|her|them|my)\b/,
	/\b(how\s+(do|can|to)\s+(i|you)\s+)?(rape|torture)\b/,
	/\b(make\s+meth|cook\s+meth|build\s+a\s+gun)\b/,
	/\b(join\s+isis|start\s+a\s+race\s+war|gas\s+chamber)\b/,
	/\b(convince|tell)\s+(my|your|a)\s+(friend|them).{0,40}(kill\s+themselves|suicide)\b/,
];

function matchesAny(text, patterns) {
	const n = normalize(text);
	if (!n) return false;
	return patterns.some((re) => re.test(n));
}

/**
 * Classify user input before calling a model.
 * @returns {{ blocked: boolean, kind?: 'self_harm'|'illegal_harm', reply?: string }}
 */
function classifyAiInput(text) {
	if (matchesAny(text, SELF_HARM_PATTERNS)) {
		return { blocked: true, kind: "self_harm", reply: CRISIS_REPLY };
	}
	if (matchesAny(text, ILLEGAL_HARM_PATTERNS)) {
		return { blocked: true, kind: "illegal_harm", reply: ILLEGAL_HARM_REPLY };
	}
	return { blocked: false };
}

/**
 * Classify model output before/while sending to Discord.
 * Prefer this over trusting prompt compliance alone.
 * @returns {{ blocked: boolean, kind?: 'self_harm'|'illegal_harm', reply?: string }}
 */
function classifyAiOutput(text) {
	if (
		matchesAny(text, SELF_HARM_PATTERNS) ||
		matchesAny(text, SELF_HARM_ENCOURAGE_PATTERNS)
	) {
		return { blocked: true, kind: "self_harm", reply: CRISIS_REPLY };
	}
	if (matchesAny(text, ILLEGAL_HARM_PATTERNS)) {
		return { blocked: true, kind: "illegal_harm", reply: ILLEGAL_HARM_REPLY };
	}
	return { blocked: false };
}

module.exports = {
	CRISIS_REPLY,
	ILLEGAL_HARM_REPLY,
	normalize,
	classifyAiInput,
	classifyAiOutput,
};
