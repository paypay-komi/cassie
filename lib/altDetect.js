// AI-assisted: alt-account detection. Compares a member's guild-scoped IP hash
// (and optional device/browser digests) against other members, producing a
// review flag. Never punishes on its own unless configured.

function confidenceLabel(score) {
	if (score >= 80) return "high";
	if (score >= 50) return "medium";
	return "low";
}

function noisyOr(weights) {
	let remaining = 1;
	for (const raw of weights || []) {
		const w = Math.max(0, Math.min(100, Number(raw) || 0));
		remaining *= 1 - w / 100;
	}
	return Math.max(0, Math.min(100, Math.round((1 - remaining) * 100 + 1e-9)));
}

// Returns { flagged, matchType, accountCount, confidence, confidenceLabel,
// matchedUserIds } for the given user/ip. Pure aside from the prisma query.
async function checkAlts({
	prisma,
	guildId,
	userId,
	ipHash,
	subnetHash = null,
	deviceHash = null,
	browserHash = null,
	cfg = {},
}) {
	const empty = { flagged: false, matchedUserIds: [] };
	if (!cfg.altDetectionEnabled) return empty;
	if (!ipHash && !deviceHash && !browserHash) return empty;

	const matched = new Map(); // userId -> { weights: number[], kinds: Set }

	function bump(uid, weight, kind) {
		if (!uid || uid === userId) return;
		const row = matched.get(uid) || { weights: [], kinds: new Set() };
		row.weights.push(weight);
		row.kinds.add(kind);
		matched.set(uid, row);
	}

	if (ipHash) {
		const or = [{ ipHash }];
		if (cfg.subnetMatching && subnetHash) or.push({ subnetHash });
		const rows = await prisma.ipAssociation.findMany({
			where: { guildId, OR: or },
			select: { userId: true, ipHash: true, subnetHash: true },
		});
		for (const r of rows) {
			if (r.ipHash === ipHash) bump(r.userId, 90, "exact");
			else if (subnetHash && r.subnetHash === subnetHash) {
				bump(r.userId, 60, "subnet");
			}
		}
	}

	if (deviceHash && prisma.deviceAssociation) {
		const rows = await prisma.deviceAssociation
			.findMany({
				where: { guildId, deviceHash },
				select: { userId: true },
			})
			.catch(() => []);
		for (const r of rows) bump(r.userId, 75, "device");
	}

	if (browserHash && prisma.deviceAssociation) {
		const rows = await prisma.deviceAssociation
			.findMany({
				where: { guildId, browserHash },
				select: { userId: true },
			})
			.catch(() => []);
		for (const r of rows) bump(r.userId, 45, "browser");
	}

	if (!matched.size) return empty;

	const matchedUserIds = [...matched.keys()];
	const accountCount = matchedUserIds.length + 1;
	const allWeights = [];
	const kinds = new Set();
	for (const row of matched.values()) {
		allWeights.push(...row.weights);
		for (const k of row.kinds) kinds.add(k);
	}
	const confidence = noisyOr(allWeights);
	let matchType = "soft";
	if (kinds.has("exact")) matchType = "exact";
	else if (kinds.has("device")) matchType = "device";
	else if (kinds.has("subnet")) matchType = "subnet";
	else if (kinds.has("browser")) matchType = "browser";

	const threshold = (cfg.altMinAccounts || 2) + (cfg.altSensitivity === "low" ? 1 : 0);
	const flagged =
		accountCount >= threshold && confidence >= (cfg.altConfidenceMin || 0);

	return {
		flagged,
		matchType,
		accountCount,
		confidence,
		confidenceLabel: confidenceLabel(confidence),
		matchedUserIds,
		ipHash,
		deviceHash,
	};
}

module.exports = { checkAlts, confidenceLabel, noisyOr };
