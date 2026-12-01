// AI-assisted: alt-account detection. Compares a member's guild-scoped IP hash
// against other members' hashes and (optionally) the coarser subnet hash,
// producing a review flag. Never punishes on its own unless configured.

function confidenceLabel(score) {
	if (score >= 80) return "high";
	if (score >= 50) return "medium";
	return "low";
}

// Returns { flagged, matchType, accountCount, confidence, confidenceLabel,
// matchedUserIds } for the given user/ip. Pure aside from the prisma query.
async function checkAlts({
	prisma,
	guildId,
	userId,
	ipHash,
	subnetHash = null,
	cfg = {},
}) {
	const empty = { flagged: false, matchedUserIds: [] };
	if (!cfg.altDetectionEnabled || !ipHash) return empty;

	const or = [{ ipHash }];
	if (cfg.subnetMatching && subnetHash) or.push({ subnetHash });

	const rows = await prisma.ipAssociation.findMany({
		where: { guildId, OR: or },
		select: { userId: true, ipHash: true, subnetHash: true },
	});

	const exactUsers = new Set([userId]);
	const subnetUsers = new Set([userId]);
	for (const r of rows) {
		if (r.ipHash === ipHash) exactUsers.add(r.userId);
		if (subnetHash && r.subnetHash === subnetHash) subnetUsers.add(r.userId);
	}

	let matchType = null;
	let users = null;
	let confidence = 0;
	if (exactUsers.size >= 2) {
		matchType = "exact";
		users = exactUsers;
		confidence = 90;
	} else if (subnetUsers.size >= 2) {
		matchType = "subnet";
		users = subnetUsers;
		confidence = 60;
	}
	if (!matchType) return empty;

	const accountCount = users.size;
	const threshold = (cfg.altMinAccounts || 2) + (cfg.altSensitivity === "low" ? 1 : 0);
	const flagged =
		accountCount >= threshold &&
		confidence >= (cfg.altConfidenceMin || 0);

	return {
		flagged,
		matchType,
		accountCount,
		confidence,
		confidenceLabel: confidenceLabel(confidence),
		matchedUserIds: [...users].filter((u) => u !== userId),
		ipHash,
	};
}

module.exports = { checkAlts, confidenceLabel };
