/**
 * Package shared-network + soft environment signals into a single "household"
 * confidence contribution so same-WiFi without a matching device stays weaker
 * than IP + device, while IP + soft locale still corroborates.
 */
function clamp(n, fallback = 0) {
	const v = Number(n);
	if (!Number.isFinite(v)) return fallback;
	return Math.max(0, Math.min(100, Math.round(v)));
}

function noisyOr(weights) {
	let remaining = 1;
	for (const raw of weights || []) {
		remaining *= 1 - clamp(raw) / 100;
	}
	return clamp((1 - remaining) * 100);
}

/**
 * @param {object} opts
 * @param {boolean} opts.sameIp
 * @param {boolean} opts.sameSubnet
 * @param {boolean} opts.sameSoft
 * @param {boolean} opts.sameDevice
 * @param {object} [opts.weights]
 * @returns {{ household: boolean, weight: number, parts: string[] }}
 */
function scoreHousehold({
	sameIp = false,
	sameSubnet = false,
	sameSoft = false,
	sameDevice = false,
	weights = {},
} = {}) {
	const parts = [];
	const stack = [];

	if (sameDevice) {
		// Device match is not "household" — it's stronger direct evidence.
		return { household: false, weight: 0, parts: ["device"] };
	}

	if (sameIp) {
		parts.push("ip");
		stack.push(clamp(weights.guildIpWeight, 90));
	} else if (sameSubnet) {
		parts.push("subnet");
		stack.push(clamp(weights.subnetWeight, 60));
	}

	if (sameSoft && (sameIp || sameSubnet)) {
		parts.push("soft");
		// Soft alone with network: capped household package, not full soft+ip stack.
		const soft = clamp(weights.softFpWeight, 25);
		const packageWeight = sameIp
			? Math.min(70, Math.round(stack[0] * 0.55 + soft))
			: Math.min(50, Math.round(stack[0] * 0.5 + soft));
		return { household: true, weight: packageWeight, parts };
	}

	if (sameIp || sameSubnet) {
		// Network without soft/device — return 0 here; callers still use raw IP edges.
		return { household: false, weight: 0, parts };
	}

	return { household: false, weight: 0, parts: [] };
}

/**
 * When young Discord accounts share other evidence, boost confidence slightly.
 * Never creates evidence alone.
 */
function youngAccountBoost({
	accountAgeDaysA,
	accountAgeDaysB,
	baseConfidence,
	thresholdDays = 7,
	boost = 8,
} = {}) {
	const a = Number(accountAgeDaysA);
	const b = Number(accountAgeDaysB);
	if (!Number.isFinite(a) || !Number.isFinite(b)) return clamp(baseConfidence);
	if (a > thresholdDays || b > thresholdDays) return clamp(baseConfidence);
	if (clamp(baseConfidence) < 40) return clamp(baseConfidence);
	return clamp(baseConfidence + boost);
}

module.exports = {
	scoreHousehold,
	youngAccountBoost,
	noisyOr,
	clamp,
};
