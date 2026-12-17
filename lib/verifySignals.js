/**
 * Record advanced verification signals (device/TLS/ASN/behavior/household/
 * invite path) as alt-detection evidence. Hashes only — never raw values.
 */
const relationshipEngine = require("./alt/relationshipEngine");
const householdScore = require("./householdScore");
const { getLogger } = require("./logger");

const log = getLogger("VerifySignals");

const EVIDENCE_LABELS = {
	guild_ip: "Same-server IP hash",
	global_ip: "Cross-server IP hash",
	subnet: "Same subnet",
	device_fp: "Device fingerprint",
	browser_fp: "Browser / Client Hints",
	soft_fp: "Locale / display",
	tls_fp: "TLS fingerprint",
	asn_fp: "Same ASN",
	behavior_fp: "Verify-page behavior",
	household: "Household package",
	invite_path: "Shared invite path",
	shared_server: "Shared servers",
	join_timing: "Join timing",
	ban_pattern: "Ban pattern",
	manual: "Manual",
};

function labelFor(type) {
	return EVIDENCE_LABELS[type] || type;
}

function snowflakeAgeDays(userId) {
	try {
		const ms = Number(BigInt(userId) >> 22n) + 1420070400000;
		if (!Number.isFinite(ms)) return null;
		return Math.max(0, (Date.now() - ms) / (24 * 60 * 60 * 1000));
	} catch {
		return null;
	}
}

async function linkMatches(prisma, {
	guildId,
	userId,
	field,
	hash,
	type,
	weight,
	enabled,
	hashVersion,
	source = "verify",
	metadata = null,
}) {
	if (!hash || enabled === false || !prisma?.deviceAssociation) return [];
	const rows = await prisma.deviceAssociation
		.findMany({
			where: { guildId, [field]: hash, userId: { not: userId } },
			select: { userId: true },
		})
		.catch((err) => {
			log.warn?.(`match query ${type} failed: ${err.message}`);
			return [];
		});
	const peers = [];
	for (const row of rows) {
		await relationshipEngine
			.recordEvidence(prisma, {
				userAId: userId,
				userBId: row.userId,
				type,
				weight,
				guildId,
				source,
				metadata: { hashVersion, ...(metadata || {}) },
			})
			.catch(() => {});
		peers.push({ userId: row.userId, type, weight });
	}
	return peers;
}

/**
 * After IP associations are stored, record fingerprint + household + invite evidence.
 * Returns a flat evidence breakdown for AltFlag / dashboards (no hashes).
 */
async function recordAdvancedEvidence(prisma, {
	guildId,
	userId,
	altCfg,
	fp,
	ipHash,
	subnetHash,
	classification = null,
}) {
	const breakdown = [];
	if (!altCfg?.enabled) return breakdown;

	const push = (type, weight, extra = {}) => {
		if (!type || !weight) return;
		breakdown.push({
			type,
			weight,
			label: labelFor(type),
			...extra,
		});
	};

	const peers = [];
	peers.push(
		...(await linkMatches(prisma, {
			guildId,
			userId,
			field: "deviceHash",
			hash: fp?.deviceHash,
			type: "device_fp",
			weight: altCfg.deviceFpWeight,
			enabled: altCfg.deviceFpEnabled,
			hashVersion: fp?.hashVersion,
		})),
	);
	peers.push(
		...(await linkMatches(prisma, {
			guildId,
			userId,
			field: "browserHash",
			hash: fp?.browserHash,
			type: "browser_fp",
			weight: altCfg.browserFpWeight,
			enabled: altCfg.browserFpEnabled,
			hashVersion: fp?.hashVersion,
		})),
	);
	peers.push(
		...(await linkMatches(prisma, {
			guildId,
			userId,
			field: "softHash",
			hash: fp?.softHash,
			type: "soft_fp",
			weight: altCfg.softFpWeight,
			enabled: altCfg.softFpEnabled,
			hashVersion: fp?.hashVersion,
		})),
	);
	peers.push(
		...(await linkMatches(prisma, {
			guildId,
			userId,
			field: "behaviorHash",
			hash: fp?.behaviorHash,
			type: "behavior_fp",
			weight: altCfg.behaviorFpWeight,
			enabled: altCfg.behaviorFpEnabled,
			hashVersion: fp?.hashVersion,
		})),
	);
	peers.push(
		...(await linkMatches(prisma, {
			guildId,
			userId,
			field: "tlsHash",
			hash: fp?.tlsHash,
			type: "tls_fp",
			weight: altCfg.tlsFpWeight,
			enabled: altCfg.tlsFpEnabled,
			hashVersion: fp?.hashVersion,
		})),
	);
	peers.push(
		...(await linkMatches(prisma, {
			guildId,
			userId,
			field: "asnHash",
			hash: fp?.asnHash,
			type: "asn_fp",
			weight: altCfg.asnFpWeight,
			enabled: altCfg.asnFpEnabled,
			hashVersion: fp?.hashVersion,
		})),
	);
	void classification;

	// Household package: same IP/subnet + soft, without device.
	if (altCfg.householdEnabled !== false && prisma.ipAssociation) {
		const ipPeers = ipHash
			? await prisma.ipAssociation
					.findMany({
						where: { guildId, ipHash, userId: { not: userId } },
						select: { userId: true },
					})
					.catch(() => [])
			: [];
		const subnetPeers =
			subnetHash
				? await prisma.ipAssociation
						.findMany({
							where: { guildId, subnetHash, userId: { not: userId } },
							select: { userId: true },
						})
						.catch(() => [])
				: [];
		const softPeers = fp?.softHash
			? await prisma.deviceAssociation
					.findMany({
						where: { guildId, softHash: fp.softHash, userId: { not: userId } },
						select: { userId: true },
					})
					.catch(() => [])
			: [];
		const devicePeers = new Set(
			peers.filter((p) => p.type === "device_fp").map((p) => p.userId),
		);
		const softSet = new Set(softPeers.map((p) => p.userId));
		const subnetSet = new Set(subnetPeers.map((p) => p.userId));

		for (const row of ipPeers) {
			if (devicePeers.has(row.userId)) continue;
			const scored = householdScore.scoreHousehold({
				sameIp: true,
				sameSubnet: false,
				sameSoft: softSet.has(row.userId),
				sameDevice: false,
				weights: altCfg,
			});
			if (!scored.household || !scored.weight) continue;
			const weight = Math.min(
				scored.weight,
				altCfg.householdWeight ?? scored.weight,
			);
			await relationshipEngine
				.recordEvidence(prisma, {
					userAId: userId,
					userBId: row.userId,
					type: "household",
					weight,
					guildId,
					source: "verify",
					metadata: { parts: scored.parts },
				})
				.catch(() => {});
			push("household", weight, { parts: scored.parts, peerUserId: row.userId });
		}
		for (const row of subnetPeers) {
			if (devicePeers.has(row.userId)) continue;
			if (ipPeers.some((p) => p.userId === row.userId)) continue;
			const scored = householdScore.scoreHousehold({
				sameIp: false,
				sameSubnet: true,
				sameSoft: softSet.has(row.userId),
				sameDevice: false,
				weights: altCfg,
			});
			if (!scored.household || !scored.weight) continue;
			const weight = Math.min(
				scored.weight,
				altCfg.householdWeight ?? scored.weight,
			);
			await relationshipEngine
				.recordEvidence(prisma, {
					userAId: userId,
					userBId: row.userId,
					type: "household",
					weight,
					guildId,
					source: "verify",
					metadata: { parts: scored.parts },
				})
				.catch(() => {});
			push("household", weight, { parts: scored.parts, peerUserId: row.userId });
		}
		void subnetSet;
	}

	// Shared invite path (hashed invite id comparison via DB join only).
	if (altCfg.invitePathEnabled !== false && prisma.inviteJoin) {
		const myJoins = await prisma.inviteJoin
			.findMany({
				where: { guildId, userId, inviteId: { not: null } },
				select: { inviteId: true },
				take: 5,
			})
			.catch(() => []);
		const inviteIds = [...new Set(myJoins.map((j) => j.inviteId).filter(Boolean))];
		for (const inviteId of inviteIds) {
			const others = await prisma.inviteJoin
				.findMany({
					where: { guildId, inviteId, userId: { not: userId } },
					select: { userId: true },
					take: 25,
				})
				.catch(() => []);
			for (const row of others) {
				await relationshipEngine
					.recordEvidence(prisma, {
						userAId: userId,
						userBId: row.userId,
						type: "invite_path",
						weight: altCfg.invitePathWeight,
						guildId,
						source: "verify",
					})
					.catch(() => {});
				push("invite_path", altCfg.invitePathWeight, { peerUserId: row.userId });
			}
		}
	}

	for (const p of peers) push(p.type, p.weight, { peerUserId: p.userId });

	// Young-account boost is applied by callers to confidence; expose ages here.
	const ageDays = snowflakeAgeDays(userId);
	return {
		breakdown: dedupeBreakdown(breakdown),
		accountAgeDays: ageDays,
		accountAgeBoost:
			altCfg.accountAgeEnabled === false
				? 0
				: Number(altCfg.accountAgeBoost) || 0,
		accountAgeDaysMax: Number(altCfg.accountAgeDaysMax) || 7,
	};
}

function dedupeBreakdown(rows) {
	const seen = new Set();
	const out = [];
	for (const row of rows) {
		const key = `${row.type}:${row.peerUserId || ""}:${row.weight}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push({
			type: row.type,
			weight: row.weight,
			label: row.label || labelFor(row.type),
			parts: row.parts || undefined,
		});
	}
	return out;
}

module.exports = {
	EVIDENCE_LABELS,
	labelFor,
	snowflakeAgeDays,
	recordAdvancedEvidence,
};
