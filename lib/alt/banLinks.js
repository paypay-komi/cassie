// Enrich tracked bans with linked accounts from detections + relationship graph.
const relationshipEngine = require("./relationshipEngine");

// Ban-list "linked accounts" should look like alt evidence, not every weak
// subnet neighbor on a shared CGNAT/household range.
const STRONG_LINK_TYPES = new Set([
	"guild_ip",
	"global_ip",
	"device_fp",
	"browser_fp",
	"manual",
]);

function isStrongLinkTypes(types) {
	return (types || []).some((t) => STRONG_LINK_TYPES.has(t));
}

/**
 * Attach linked accounts to each tracked ban so the Review bans list can show
 * who is connected — from detections (scan seed ↔ alt) and the relationship graph.
 */
async function enrichBansWithLinks(prisma, guildId, bans, config) {
	if (!bans?.length) return bans || [];
	const banUserIds = [...new Set(bans.map((b) => String(b.userId)).filter(Boolean))];
	if (!banUserIds.length) return bans;

	const allowGlobalIp = Boolean(
		config?.enabled &&
			config.globalIpMatchingEnabled &&
			config.useGlobalIpForConfidence,
	);

	const [relatedDetections, rawRelationships] = await Promise.all([
		prisma.altDetection
			.findMany({
				where: {
					guildId,
					OR: [
						{ bannedUserId: { in: banUserIds } },
						{ targetUserId: { in: banUserIds } },
					],
				},
				orderBy: { confidence: "desc" },
				take: 200,
				select: {
					id: true,
					targetUserId: true,
					bannedUserId: true,
					confidence: true,
					confidenceLabel: true,
					status: true,
					types: true,
					pathUserIds: true,
					hops: true,
				},
			})
			.catch(() => []),
		prisma.altRelationship
			.findMany({
				where: {
					OR: [
						{ userAId: { in: banUserIds } },
						{ userBId: { in: banUserIds } },
					],
				},
				orderBy: { confidence: "desc" },
				take: 400,
			})
			.catch(() => []),
	]);

	return bans.map((ban) => {
		const userId = String(ban.userId);
		const linked = new Map();

		const add = (otherId, meta) => {
			const id = String(otherId || "");
			if (!id || id === userId) return;
			const prev = linked.get(id);
			if (!prev || (meta.confidence || 0) > (prev.confidence || 0)) {
				linked.set(id, { userId: id, ...meta });
			}
		};

		for (const d of relatedDetections) {
			if (String(d.bannedUserId) === userId) {
				add(d.targetUserId, {
					confidence: d.confidence,
					confidenceLabel: d.confidenceLabel,
					source: "detection",
					role: "linked_alt",
					status: d.status,
					types: d.types || [],
					hops: d.hops,
				});
				for (const hop of d.pathUserIds || []) {
					add(hop, {
						confidence: d.confidence,
						confidenceLabel: d.confidenceLabel,
						source: "detection_path",
						role: "path",
						status: d.status,
						types: d.types || [],
						hops: d.hops,
					});
				}
			}
			if (String(d.targetUserId) === userId) {
				add(d.bannedUserId, {
					confidence: d.confidence,
					confidenceLabel: d.confidenceLabel,
					source: "detection",
					role: "seed_ban",
					status: d.status,
					types: d.types || [],
					hops: d.hops,
				});
				for (const hop of d.pathUserIds || []) {
					add(hop, {
						confidence: d.confidence,
						confidenceLabel: d.confidenceLabel,
						source: "detection_path",
						role: "path",
						status: d.status,
						types: d.types || [],
						hops: d.hops,
					});
				}
			}
		}

		for (const raw of rawRelationships) {
			// Critical: the batch query returns edges for ANY ban on the page.
			// Only attach an edge when this ban is actually one endpoint.
			const a = String(raw.userAId);
			const b = String(raw.userBId);
			if (a !== userId && b !== userId) continue;

			const rel = relationshipEngine.effectiveRelationship(raw, config, {
				allowGlobalIp,
			});
			if (!rel) continue;
			if (!isStrongLinkTypes(rel.types)) continue;

			const other = a === userId ? b : a;
			add(other, {
				confidence: rel.confidence,
				confidenceLabel: rel.confidenceLabel,
				source: "relationship",
				role: "related",
				types: rel.types || [],
			});
		}

		const linkedAccounts = [...linked.values()]
			.sort((a, b) => (b.confidence || 0) - (a.confidence || 0))
			.slice(0, 12);

		return { ...ban, linkedAccounts };
	});
}

module.exports = { enrichBansWithLinks, isStrongLinkTypes, STRONG_LINK_TYPES };
