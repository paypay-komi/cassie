// XP curves for levelmod. "legacy" matches Cassie's existing formula so a
// guild that only flips one setting does not reshuffle everyone's level.

const MAX_LEVEL_WALK = 10000;
const MAX_STEP = 9e15;

function clampStep(n) {
	if (!Number.isFinite(n) || n < 1) return 1;
	return Math.min(MAX_STEP, Math.round(n));
}

function curveOf(settings = {}) {
	return {
		// Accept either a settings row (`curve`) or an already-built curve (`kind`).
		kind: settings.kind || settings.curve || "legacy",
		multiplier: Number(settings.multiplier ?? settings.curveMultiplier ?? 1) || 1,
		linearStep: Number(settings.linearStep ?? 100) || 100,
		flatXp: Number(settings.flatXp ?? 100) || 100,
		expBase: Number(settings.expBase ?? 80) || 80,
		expGrowth: Number(settings.expGrowth ?? 1.2) || 1.2,
		maxLevel: Math.max(0, Math.floor(Number(settings.maxLevel ?? 0) || 0)),
	};
}

/** XP required to go from `level` to `level + 1`. */
function xpToNext(curve, level) {
	const c = typeof curve === "string" ? { kind: curve, multiplier: 1 } : curveOf(curve);
	const lvl = Math.max(0, Math.floor(Number(level) || 0));
	const mult = c.multiplier > 0 ? c.multiplier : 1;
	let raw;
	if (c.kind === "linear") raw = c.linearStep * mult;
	else if (c.kind === "flat") raw = c.flatXp * mult;
	else if (c.kind === "exponential") {
		const growth = c.expGrowth > 1 ? c.expGrowth : 1.2;
		raw = c.expBase * growth ** lvl * mult;
	} else {
		// Cassie's built-in curve: 5L^2 + 50L + 100.
		raw = (5 * lvl * lvl + 50 * lvl + 100) * mult;
	}
	return clampStep(raw);
}

function totalXpForLevel(curve, level) {
	const target = Math.max(0, Math.floor(Number(level) || 0));
	const cap = curveOf(curve).maxLevel;
	const stop = cap > 0 ? Math.min(target, cap) : target;
	let total = 0;
	for (let i = 0; i < stop && i < MAX_LEVEL_WALK; i++) {
		total += xpToNext(curve, i);
		if (total >= MAX_STEP) return MAX_STEP;
	}
	return total;
}

function levelFromTotal(curve, totalXp) {
	const c = curveOf(curve);
	let remaining = Math.max(0, Math.floor(Number(totalXp) || 0));
	let level = 0;
	const cap = c.maxLevel > 0 ? c.maxLevel : MAX_LEVEL_WALK;
	while (level < cap && level < MAX_LEVEL_WALK) {
		const need = xpToNext(c, level);
		if (remaining < need) break;
		remaining -= need;
		level++;
	}
	const needed = level >= (c.maxLevel > 0 ? c.maxLevel : Infinity) ? 0 : xpToNext(c, level);
	return { level, current: remaining, needed };
}

/**
 * Add `gain` onto `totalXp`, stopping at the max-level cap.
 * Returns the stored total and the gain that actually landed.
 */
function applyGain(curve, totalXp, gain) {
	const c = curveOf(curve);
	const before = Math.max(0, Math.floor(Number(totalXp) || 0));
	const add = Math.max(0, Math.floor(Number(gain) || 0));
	if (c.maxLevel > 0) {
		const cap = totalXpForLevel(c, c.maxLevel);
		if (before >= cap) return { xp: cap, gain: 0, capped: true };
		if (before + add > cap) return { xp: cap, gain: cap - before, capped: true };
	}
	return { xp: before + add, gain: add, capped: false };
}

function xpForExactLevel(curve, level) {
	return totalXpForLevel(curve, level);
}

function xpForProgress(curve, level, progress) {
	const lvl = Math.max(0, Math.floor(Number(level) || 0));
	const needed = xpToNext(curve, lvl);
	const room = Math.max(0, needed - 1);
	const clamped = Math.max(0, Math.min(room, Math.floor(Number(progress) || 0)));
	return totalXpForLevel(curve, lvl) + clamped;
}

module.exports = {
	curveOf,
	xpToNext,
	totalXpForLevel,
	levelFromTotal,
	applyGain,
	xpForExactLevel,
	xpForProgress,
};
