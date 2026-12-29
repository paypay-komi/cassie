// Post-ban scan: walk the global relationship graph from a banned account and
// create reviewable detections for members of the guild that banned them.
//
// The relationship graph is global, but every scan evaluates edges against the
// *current guild's* weights, signal switches, and global-IP opt-in. This is why
// `AltRelationship.confidence` is only a cache: `effectiveRelationship()`
// re-derives the edge for this guild before traversal.
const altConfig = require("./config");
const relationshipEngine = require("./relationshipEngine");
const notifier = require("./notifier");
const enforcer = require("./enforcer");
const signals = require("./signals");
const { getLogger } = require("../logger");

const log = getLogger("AltDetector");

function emptyResult(incomplete = false, reasons = []) {
	return { scanned: 0, detections: 0, incomplete, reasons };
}

// -1 means "use the configured path cap", and a configured cap of -1 means
// unlimited. Unlimited traversal is still bounded by maxAccountsPerCheck.
function resolveMaxDepth(config, depth) {
	const configured = Number(config?.maxPathHops);
	const cap = configured === -1 ? Infinity : Math.max(1, configured || 4);
	if (depth === -1 || depth === undefined || depth === null) return cap;
	return Math.min(Math.max(0, Number(depth) || 0), cap);
}

function signalsEnabled(config) {
	return (
		(config?.sharedServerEnabled !== false && Number(config?.sharedServerWeight) > 0) ||
		(config?.joinTimingEnabled !== false && Number(config?.joinTimingWeight) > 0) ||
		(config?.banPatternEnabled !== false && Number(config?.banPatternWeight) > 0)
	);
}

function cooldownBlocked(existing, config, now = Date.now()) {
	if (!existing || !["notified", "reviewed"].includes(existing.status)) {
		return false;
	}
	const minutes = Number(config?.cooldownMinutes);
	if (!(minutes > 0)) return false;
	const updated = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
	return Number.isFinite(updated) && now - updated < minutes * 60 * 1000;
}

/**
 * Scan the global graph from one banned user and create server-specific
 * detections. `source` distinguishes ban, retro, and future-join runs so their
 * independent switches are respected. Returns `incomplete` when account,
 * candidate, or relationship caps prevent a full investigation.
 */
async function detectForBan({
	client,
	prisma,
	guildId,
	bannedUserId,
	depth = -1,
	config = null,
	legacyCfg = null,
	notify = true,
	enforce = true,
	source = "ban",
	onlyUserIds = null,
}) {
	if (!client || !prisma || !guildId || !bannedUserId) {
		return emptyResult();
	}
	const cfg = config || (await altConfig.getConfig(prisma, guildId));
	if (!cfg?.enabled) return emptyResult();
	if (source === "ban" && !cfg.banChecksEnabled) return emptyResult();
	// When existing-member checks are disabled, ban scans only keep the graph
	// warm; the join event performs the actual future-join detection.
	if (source === "ban" && cfg.checkExistingMembersOnBan === false) {
		return emptyResult(false, ["existing-member-checks-disabled"]);
	}
	if (source === "retro" && !cfg.retrospectiveEnabled) {
		return emptyResult(false, ["retrospective-disabled"]);
	}

	const maxDepth = resolveMaxDepth(cfg, depth);
	if (maxDepth < 1) return emptyResult();

	const guild =
		client.guilds.cache.get(guildId) ||
		(await client.guilds.fetch(guildId).catch(() => null));
	if (!guild) return emptyResult();

	const legacy =
		legacyCfg ||
		(await prisma.altGuardConfig.findUnique({ where: { guildId } }).catch(() => null));

	const allowGlobalIp = Boolean(
		cfg.globalIpMatchingEnabled && cfg.useGlobalIpForConfidence,
	);
	const canSignal = signalsEnabled(cfg);
	const maxRelationships = Math.max(
		1,
		Number(cfg.maxRelationshipsPerNode) || 500,
	);
	const cap = Math.max(1, Number(cfg.maxAccountsPerCheck) || 100);
	const targetFilter = onlyUserIds ? new Set([...onlyUserIds].map(String)) : null;

	const visited = new Set([String(bannedUserId)]);
	// Best path confidence seen per account. This lets a later, stronger path
	// replace a weak first path without re-processing cycles forever.
	const bestConfidence = new Map([[String(bannedUserId), 100]]);
	const queue = [
		{
			userId: String(bannedUserId),
			path: [String(bannedUserId)],
			edgeIds: [],
			edgeTypes: [],
			edgePairs: [],
			confidences: [],
			hasDirectIp: false,
		},
	];
	const candidates = new Map();
	const pairCache = new Map();
	const memberCache = new Map();
	const reasons = [];

	async function getMember(userId) {
		if (memberCache.has(userId)) return memberCache.get(userId);
		const member =
			guild.members.cache.get(userId) ||
			(await guild.members.fetch(userId).catch(() => null));
		memberCache.set(userId, member || null);
		return member || null;
	}

	while (queue.length && visited.size < cap) {
		const node = queue.shift();
		if (node.edgeIds.length >= maxDepth) continue;

		// Do not filter by the cached global confidence: this guild's weights
		// may be higher or lower, and disabled signals must be removable.
		const rels = await prisma.altRelationship.findMany({
			where: {
				OR: [{ userAId: node.userId }, { userBId: node.userId }],
			},
			take: maxRelationships + 1,
		});
		if (rels.length > maxRelationships) {
			reasons.push("relationship-cap");
			rels.length = maxRelationships;
		}

		for (const rawRel of rels) {
			let rel = pairCache.get(rawRel.pairKey);
			if (rel === undefined) {
				rel = rawRel;
				if (canSignal) {
					const enriched = await signals
						.recordPairSignals({
							prisma,
							config: cfg,
							userAId: node.userId,
							userBId:
								rawRel.userAId === node.userId
									? rawRel.userBId
									: rawRel.userAId,
							excludeGuildId: guildId,
						})
						.catch((err) => {
							log.warn?.(`signal enrichment failed: ${err.message}`);
							reasons.push("signal-error");
							return null;
						});
					if (enriched) rel = enriched;
				}
				rel = relationshipEngine.effectiveRelationship(rel, cfg, {
					allowGlobalIp,
				});
				pairCache.set(rawRel.pairKey, rel);
			}
			if (!rel) continue;

			const next = rel.userAId === node.userId ? rel.userBId : rel.userAId;
			if (!next) continue;

			const hops = node.edgeIds.length + 1;
			const confidences = [...node.confidences, rel.confidence];
			const pathConfidence = relationshipEngine.pathConfidence(confidences);
			const needed =
				hops > 1
					? Number(cfg.indirectMinConfidence) || cfg.minConfidence
					: Number(cfg.minConfidence);
			if (pathConfidence < needed) continue;
			if (hops > 1 && !cfg.allowIndirectDetection) continue;
			const previousBest = bestConfidence.get(next);
			if (previousBest !== undefined && previousBest >= pathConfidence) continue;
			if (!visited.has(next)) {
				if (visited.size >= cap) {
					reasons.push("account-cap");
					continue;
				}
				visited.add(next);
			}
			bestConfidence.set(next, pathConfidence);

			const path = [...node.path, next];
			const edgeIds = [...node.edgeIds, rel.id];
			const edgeTypes = [...new Set([...node.edgeTypes, ...(rel.types || [])])];
			const edgePairs = [...node.edgePairs, rel.pairKey];
			const hasDirectIp = node.hasDirectIp || Boolean(rel.hasDirectIp);

			const isTarget = !targetFilter || targetFilter.has(next);
			if (isTarget) {
				const member = await getMember(next);
				if (member && !member.user.bot) {
					const existing = candidates.get(next);
					if (!existing || pathConfidence > existing.confidence) {
						candidates.set(next, {
							userId: next,
							path,
							edgeIds,
							edgeTypes,
							edgePairs,
							confidences,
							confidence: pathConfidence,
							hops,
							hasDirectIp,
							member,
						});
					}
				}
			}

			queue.push({
				userId: next,
				path,
				edgeIds,
				edgeTypes,
				edgePairs,
				confidences,
				hasDirectIp,
			});
		}
	}
	if (queue.length) reasons.push("account-cap");

	const limit = Math.max(1, Number(cfg.maxAccountsPerInvestigation) || 25);
	if (candidates.size > limit) reasons.push("investigation-cap");

	let detections = 0;
	for (const candidate of [...candidates.values()]
		.sort((a, b) => b.confidence - a.confidence)
		.slice(0, limit)) {
		const member = candidate.member;
		const roleIds = member ? [...member.roles.cache.keys()] : [];
		if (
			altConfig.isExempt(
				cfg,
				candidate.userId,
				roleIds,
				altConfig.confidenceLabel(candidate.confidence),
				{ confidence: candidate.confidence, types: candidate.edgeTypes },
			)
		) {
			continue;
		}

		const evidence = await prisma.altEvidence.findMany({
			where: { pairKey: { in: candidate.edgePairs } },
			select: { id: true, type: true },
		});
		const evidenceIds = evidence
			.filter((row) => altConfig.signalEnabled(cfg, row.type))
			.map((row) => row.id);

		const dedupeKey = `alt:${guildId}:${candidate.userId}:${bannedUserId}`;
		const existing = await prisma.altDetection.findUnique({
			where: { dedupeKey },
		});
		if (existing && ["dismissed", "exempt", "actioned"].includes(existing.status)) {
			continue;
		}
		if (
			existing &&
			existing.status === "reviewed" &&
			existing.confidence >= candidate.confidence
		) {
			continue;
		}

		const label = altConfig.confidenceLabel(candidate.confidence);
		const rule = altConfig.ruleForConfidence(cfg.rules, candidate.confidence);
		const data = {
			guildId,
			targetUserId: candidate.userId,
			bannedUserId,
			relationshipId: candidate.edgeIds[candidate.edgeIds.length - 1] || null,
			confidence: candidate.confidence,
			confidenceLabel: label,
			hops: candidate.hops,
			direct: candidate.hops === 1,
			pathUserIds: candidate.path,
			pathEdgeIds: candidate.edgeIds,
			evidenceIds,
			types: candidate.edgeTypes,
			reviewRequired: altConfig.reviewRequired(cfg, rule),
			status: "pending",
		};

		const detection = existing
			? await prisma.altDetection.update({ where: { id: existing.id }, data })
			: await prisma.altDetection
					.create({ data: { dedupeKey, ...data } })
					.catch((err) => {
						if (err?.code === "P2002") return null;
						throw err;
					});
		if (!detection) continue;
		detections++;

		await prisma.altAuditLog
			.create({
				data: {
					guildId,
					action: "detection_created",
					targetUserId: candidate.userId,
					metadata: {
						detectionId: detection.id,
						bannedUserId,
						confidence: candidate.confidence,
						hops: candidate.hops,
						source,
					},
				},
			})
			.catch((err) => log.warn?.(`audit write failed: ${err.message}`));

		const blockedByCooldown = cooldownBlocked(existing, cfg);
		const canNotify =
			notify &&
			cfg.notifyEnabled &&
			(candidate.hops === 1 || cfg.allowIndirectNotification) &&
			!blockedByCooldown;
		if (canNotify) {
			await notifier
				.notifyDetection({
					client,
					prisma,
					guild,
					detection,
					config: cfg,
					legacyCfg: legacy,
					bannedUserId,
				})
				.catch((err) => log.warn?.(`notify failed: ${err.message}`));
		}

		if (enforce && cfg.autoEnforceEnabled && rule && !blockedByCooldown) {
			await enforcer
				.applyDetection({
					client,
					prisma,
					guild,
					detection,
					config: cfg,
					rule,
				})
				.catch((err) => log.warn?.(`enforce failed: ${err.message}`));
		}
	}

	const incomplete = reasons.length > 0;
	if (incomplete) {
		await prisma.altAuditLog
			.create({
				data: {
					guildId,
					action: "scan_incomplete",
					targetUserId: bannedUserId,
					metadata: {
						source,
						reasons: [...new Set(reasons)],
						visited: visited.size,
						candidates: candidates.size,
						accountCap: cap,
						investigationCap: limit,
						maxRelationships,
					},
				},
			})
			.catch((err) => log.warn?.(`audit write failed: ${err.message}`));
	}

	return {
		scanned: visited.size,
		detections,
		incomplete,
		reasons: [...new Set(reasons)],
	};
}

module.exports = {
	resolveMaxDepth,
	detectForBan,
};