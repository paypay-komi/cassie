// Pure XP award rules: sources, cooldowns, effort, vote boost, voice scaling,
// channel toggles, and stack-or-highest boosters. No Discord, no Prisma.

const { applyGain, curveOf, levelFromTotal } = require("./curve");

function rollRange(min, max, rng = Math.random) {
	const lo = Math.max(0, Math.floor(Number(min) || 0));
	const hi = Math.max(lo, Math.floor(Number(max) || 0));
	if (hi === 0 && lo === 0) return 0;
	const n = typeof rng === "function" ? rng() : Math.random();
	return lo + Math.floor(Math.max(0, Math.min(0.999999, n)) * (hi - lo + 1));
}

function wordCount(content) {
	const text = String(content || "").trim();
	if (!text) return 0;
	return text.split(/\s+/).filter(Boolean).length;
}

function wordXp(content, perWord, min, max) {
	const words = wordCount(content);
	const each = Math.max(0, Math.floor(Number(perWord) || 0));
	let raw = words * each;
	const lo = Math.max(0, Math.floor(Number(min) || 0));
	const hi = Math.max(0, Math.floor(Number(max) || 0));
	if (hi > 0) raw = Math.min(hi, raw);
	if (lo > 0 && words > 0) raw = Math.max(lo, raw);
	return raw;
}

function effortBonus({ length = 0, images = 0, perChars = 50, imageBonus = 0, enabled = false }) {
	if (!enabled) return 0;
	const step = Math.max(1, Math.floor(Number(perChars) || 50));
	const fromLen = Math.floor(Math.max(0, Number(length) || 0) / step);
	const fromImg = (Number(images) || 0) > 0 ? Math.max(0, Math.floor(Number(imageBonus) || 0)) : 0;
	return fromLen + fromImg;
}

function combineMultipliers(values, mode) {
	const nums = (values || [])
		.map((n) => Number(n))
		.filter((n) => Number.isFinite(n) && n > 0);
	if (!nums.length) return 1;
	if (mode === "highest") return Math.max(...nums);
	return nums.reduce((a, b) => a * b, 1);
}

function channelAllowed(settings, info) {
	if (info?.forum && settings?.xpForums === false) return false;
	if (info?.thread && settings?.xpThreads === false) return false;
	if (info?.textInVoice && settings?.xpTextInVoice === false) return false;
	if (info?.slash && settings?.xpSlash === false) return false;
	return true;
}

function cooldownOpen(untilMs, now) {
	if (!untilMs) return true;
	return Number(now) >= Number(untilMs);
}

function nextCooldown(now, seconds) {
	const sec = Math.max(0, Math.floor(Number(seconds) || 0));
	return Number(now) + sec * 1000;
}

function voteActive(until, now) {
	if (!until) return false;
	const t = until instanceof Date ? until.getTime() : Number(until);
	return Number.isFinite(t) && t > Number(now);
}

function boostUntil(now, minutes) {
	const mins = Math.max(1, Math.floor(Number(minutes) || 60));
	return new Date(Number(now) + mins * 60 * 1000);
}

/**
 * Decide a text-message hop.
 * `input.lastUntil` is the epoch ms when the member may earn again.
 */
function decideTextAward(settings, input) {
	if (!channelAllowed(settings, input)) return { skip: true, reason: "channel", gain: 0 };
	if (!cooldownOpen(input.lastUntil, input.now)) return { skip: true, reason: "cooldown", gain: 0 };

	let gain;
	if (settings.textPerWord) {
		gain = wordXp(input.content, settings.textWordXp, settings.textMin, settings.textMax);
	} else if ((settings.textMax ?? 0) <= 0 && (settings.textMin ?? 0) <= 0) {
		return { skip: true, reason: "disabled", gain: 0 };
	} else {
		gain = rollRange(settings.textMin, settings.textMax, input.rng);
	}

	gain += effortBonus({
		length: String(input.content || "").length,
		images: input.imageCount || 0,
		perChars: settings.effortPerChars,
		imageBonus: settings.effortImageBonus,
		enabled: settings.effortEnabled,
	});

	const multipliers = [...(input.multipliers || [])];
	if (input.voteActive && settings.voteBoostEnabled !== false) {
		multipliers.push(settings.voteBoostMultiplier || 1);
	}
	const mult = combineMultipliers(multipliers, settings.boosterMode);
	gain = Math.max(0, Math.round(gain * mult));

	const applied = applyGain(curveOf(settings), input.totalXp || 0, gain);
	if (applied.gain <= 0) return { skip: true, reason: applied.capped ? "cap" : "zero", gain: 0, capped: applied.capped };
	return {
		skip: false,
		gain: applied.gain,
		xp: applied.xp,
		capped: applied.capped,
		cooldownUntil: nextCooldown(input.now, settings.textCooldownSec),
	};
}

function decideReactionAward(settings, input) {
	if (!settings?.reactionXpEnabled) return { skip: true, reason: "disabled", gain: 0 };
	const side = input.side === "received" ? "received" : "given";
	const min = side === "received" ? settings.reactionReceivedMin : settings.reactionGivenMin;
	const max = side === "received" ? settings.reactionReceivedMax : settings.reactionGivenMax;
	const cool = side === "received" ? settings.reactionReceivedCooldownSec : settings.reactionGivenCooldownSec;
	if (!cooldownOpen(input.lastUntil, input.now)) return { skip: true, reason: "cooldown", gain: 0 };
	if ((max ?? 0) <= 0 && (min ?? 0) <= 0) return { skip: true, reason: "disabled", gain: 0 };
	let gain = rollRange(min, max, input.rng);
	const multipliers = [...(input.multipliers || [])];
	if (input.voteActive && settings.voteBoostEnabled !== false) multipliers.push(settings.voteBoostMultiplier || 1);
	gain = Math.max(0, Math.round(gain * combineMultipliers(multipliers, settings.boosterMode)));
	const applied = applyGain(curveOf(settings), input.totalXp || 0, gain);
	if (applied.gain <= 0) return { skip: true, reason: "zero", gain: 0 };
	return {
		skip: false,
		gain: applied.gain,
		xp: applied.xp,
		cooldownUntil: nextCooldown(input.now, cool),
	};
}

function decideVoiceAward(settings, input) {
	const members = Math.max(0, Math.floor(Number(input.members) || 0));
	const minMembers = Math.max(1, Math.floor(Number(settings.voiceMinMembers) || 1));
	if (members < minMembers) return { skip: true, reason: "lonely", gain: 0 };
	const seconds = Math.max(0, Math.floor(Number(input.seconds) || 0));
	const cool = Math.max(1, Math.floor(Number(settings.voiceCooldownSec) || 60));
	if (seconds < cool) return { skip: true, reason: "short", gain: 0 };

	const min = settings.voiceMin ?? 5;
	const max = settings.voiceMax ?? 5;
	const rolls = Math.max(1, Math.round(seconds / cool));
	let each;
	if (min === max) each = min;
	else each = rollRange(min, max, input.rng);
	let gain = each * rolls;
	if (settings.voiceAntiAfk && (input.selfMuted || input.selfDeaf)) {
		const scale = Math.max(0, Math.min(1, Number(settings.voiceAfkScale ?? 0.25)));
		gain = Math.round(gain * scale);
	}
	const multipliers = [...(input.multipliers || [])];
	if (input.voteActive && settings.voteBoostEnabled !== false) multipliers.push(settings.voteBoostMultiplier || 1);
	gain = Math.max(0, Math.round(gain * combineMultipliers(multipliers, settings.boosterMode)));
	const applied = applyGain(curveOf(settings), input.totalXp || 0, gain);
	if (applied.gain <= 0) return { skip: true, reason: "zero", gain: 0 };
	return { skip: false, gain: applied.gain, xp: applied.xp };
}

function levelsAround(settings, xpBefore, gain) {
	const curve = curveOf(settings);
	const before = levelFromTotal(curve, xpBefore);
	const applied = applyGain(curve, xpBefore, gain);
	const after = levelFromTotal(curve, applied.xp);
	return {
		before,
		after,
		gain: applied.gain,
		xp: applied.xp,
		leveledUp: after.level > before.level,
	};
}

function parseOnOff(value) {
	const v = String(value || "").toLowerCase();
	if (["on", "true", "yes", "enable", "enabled"].includes(v)) return true;
	if (["off", "false", "no", "disable", "disabled"].includes(v)) return false;
	return null;
}

function clampMultiplier(n) {
	const v = Number(n);
	if (!Number.isFinite(v) || v < 0.1 || v > 100) return null;
	return v;
}

const CURVES = new Set(["legacy", "linear", "exponential", "flat"]);

function parseCurve(kind) {
	const v = String(kind || "").toLowerCase();
	if (v === "exp") return "exponential";
	if (CURVES.has(v)) return v;
	return null;
}

module.exports = {
	rollRange,
	wordCount,
	wordXp,
	effortBonus,
	combineMultipliers,
	channelAllowed,
	cooldownOpen,
	nextCooldown,
	voteActive,
	boostUntil,
	decideTextAward,
	decideReactionAward,
	decideVoiceAward,
	levelsAround,
	parseOnOff,
	clampMultiplier,
	parseCurve,
};
