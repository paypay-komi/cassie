const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const altGuard = require("../../../lib/altGuard");
const altConfig = require("../../../lib/alt/config");
const relationshipEngine = require("../../../lib/alt/relationshipEngine");
const jobs = require("../../../lib/alt/jobs");
const enforcer = require("../../../lib/alt/enforcer");
const { enrichBansWithLinks } = require("../../../lib/alt/banLinks");
const banTracker = require("../../../lib/alt/banTracker");

const ACTIONS = new Set(["none", "log", "notify", "warn", "timeout", "kick", "ban"]);
const SCOPES = new Set(["all", "low", "medium", "high", "confirmed"]);
const REVIEW_STATUS = new Set(["reviewed", "dismissed"]);
const DETECTION_STATUSES = new Set([
	"pending",
	"notified",
	"reviewed",
	"dismissed",
	"exempt",
	"actioning",
	"actioned",
]);
const TARGET_TYPES = new Set(["user", "role"]);
const IP_EVIDENCE = [
	"guild_ip",
	"global_ip",
	"subnet",
	"device_fp",
	"browser_fp",
	"soft_fp",
];

function clampInt(value, fallback, min, max) {
	// Number(null) and Number("") are 0, so treat blanks as missing first.
	if (value === null || value === undefined) return fallback;
	if (typeof value === "string" && !value.trim()) return fallback;
	const n = Number(value);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, Math.round(n)));
}

function text(value, max = 500) {
	if (value === null || value === undefined) return null;
	const s = String(value).trim();
	return s ? s.slice(0, max) : null;
}

function bool(value, fallback = false) {
	if (typeof value === "boolean") return value;
	if (value === "true" || value === 1 || value === "1") return true;
	if (value === "false" || value === 0 || value === "0") return false;
	return fallback;
}

async function audit(prisma, guildId, actorId, action, targetUserId, metadata) {
	await prisma.altAuditLog
		.create({
			data: { guildId, actorId, action, targetUserId, metadata },
		})
.catch((err) =>
			console.warn(`[guild-altdetect] audit write failed: ${err.message}`),
		);
}

module.exports = {
	path: "/api/data/guild-altdetect",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}
		const body = req.body || {};
		const { guildId, action } = body;
		if (!guildId || !action) {
			return res.status(400).json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}
		const actorId = req.session.user.id;

		try {
			if (action === "load") {
				const config = await altConfig.getConfig(db.prisma, guildId, {
					fresh: true,
				});
				// If Cassie has no tracked bans, import Discord's ban list once so
				// offline bans still show up (and can seed scans).
				const trackedBefore = await db.prisma.altBan.count({
					where: { guildId, active: true },
				});
				if (trackedBefore === 0) {
					const client = req.app?.locals?.client;
					const guild =
						client?.guilds?.cache?.get(guildId) ||
						(client?.guilds?.fetch
							? await client.guilds.fetch(guildId).catch(() => null)
							: null);
					if (guild) {
						await banTracker
							.syncDiscordBans(db.prisma, guild, {
								queueScans: Boolean(config.enabled && config.banChecksEnabled),
								depth: config.banTriggerDepth,
								config,
							})
							.catch(() => null);
					}
				}
				const detectionOffset = Math.max(
					0,
					Number(body.detectionOffset) || 0,
				);
				const detectionLimit = Math.max(
					1,
					Math.min(100, Number(body.detectionLimit) || 25),
				);
				const status = String(body.detectionStatus || "all");
				if (status !== "all" && !DETECTION_STATUSES.has(status)) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid detection status" });
				}
				const detectionWhere =
					status === "all" ? { guildId } : { guildId, status };
				const [
					detections,
					detectionTotal,
					allDetections,
					bans,
					pending,
					activeBans,
				] =
					await Promise.all([
						db.prisma.altDetection.findMany({
							where: detectionWhere,
							orderBy: { createdAt: "desc" },
							skip: detectionOffset,
							take: detectionLimit + 1,
						}),
						db.prisma.altDetection.count({ where: detectionWhere }),
						status === "all"
							? null
							: db.prisma.altDetection.count({ where: { guildId } }),
						db.prisma.altBan.findMany({
							where: { guildId, active: true },
							orderBy: { bannedAt: "desc" },
							take: 25,
						}),
						db.prisma.altDetection.count({
							where: { guildId, status: { in: ["pending", "notified"] } },
						}),
						db.prisma.altBan.count({ where: { guildId, active: true } }),
					]);
				const hasMore = detections.length > detectionLimit;
				if (hasMore) detections.pop();
				const evidenceIds = [
					...new Set(
						detections.flatMap((d) =>
							Array.isArray(d.evidenceIds) ? d.evidenceIds : [],
						),
					),
				];
				const evidenceRows = evidenceIds.length
					? await db.prisma.altEvidence
							.findMany({
								where: { id: { in: evidenceIds } },
								select: { id: true, type: true, weight: true },
							})
							.catch(() => [])
					: [];
				const evidenceById = new Map(evidenceRows.map((e) => [e.id, e]));
				const LABEL = {
					guild_ip: "Same-server IP",
					global_ip: "Cross-server IP",
					subnet: "Subnet",
					device_fp: "Device fingerprint",
					browser_fp: "Browser hints",
					soft_fp: "Locale / display",
					tls_fp: "TLS fingerprint",
					asn_fp: "ASN",
					behavior_fp: "Verify behavior",
					household: "Household package",
					invite_path: "Invite path",
					shared_server: "Shared servers",
					join_timing: "Join timing",
					ban_pattern: "Ban pattern",
					manual: "Manual",
				};
				const enriched = detections.map((d) => {
					const breakdown = (d.evidenceIds || [])
						.map((id) => evidenceById.get(id))
						.filter(Boolean)
						.map((e) => ({
							type: e.type,
							weight: e.weight,
							label: LABEL[e.type] || e.type,
						}));
					return { ...d, evidenceBreakdown: breakdown };
				});
				const bansWithLinks = await enrichBansWithLinks(
					db.prisma,
					guildId,
					bans,
					config,
				);
				return res.json({
					ok: true,
					config,
					detections: enriched,
					detectionTotal,
					detectionOffset,
					detectionLimit,
					hasMore,
					bans: bansWithLinks,
					detectionStatus: status,
					stats: {
						pending,
						activeBans,
						detections: allDetections ?? detectionTotal,
					},
				});
			}

			if (action === "save") {
				const before = await altConfig.getConfig(db.prisma, guildId, {
					fresh: true,
				});
				const data = altConfig.buildConfigData(body);
				await db.prisma.altDetectionConfig.upsert({
					where: { guildId },
					create: { guildId, ...data },
					update: data,
				});
				altConfig.invalidate(guildId);

				// Only mirror the master switch when it changes, so an explicit
				// legacy verification-check choice survives unrelated saves.
				const enabledChanged =
					data.enabled !== undefined &&
					data.enabled !== Boolean(before?.enabled);
				if (data.globalIpMatchingEnabled !== undefined || enabledChanged) {
					await db.prisma.altGuardConfig
						.updateMany({
							where: { guildId },
							data: {
								globalMatching: data.globalIpMatchingEnabled ?? undefined,
								altDetectionEnabled: enabledChanged ? data.enabled : undefined,
							},
						})
						.catch((err) =>
							console.warn(
								`[guild-altdetect] legacy mirror failed: ${err.message}`,
							),
						);
					altGuard.invalidateGuild(guildId);
				}

				const config = await altConfig.getConfig(db.prisma, guildId, {
					fresh: true,
				});

				// Live bans are always recorded. When ban scanning becomes active,
				// backfill Discord's ban list so offline / pre-enable bans seed scans.
				const scanningBefore =
					Boolean(before?.enabled) && before?.banChecksEnabled !== false;
				const scanningNow =
					Boolean(config.enabled) && config.banChecksEnabled !== false;
				let banSync = null;
				if (scanningNow && !scanningBefore) {
					const client = req.app?.locals?.client;
					const guild =
						client?.guilds?.cache?.get(guildId) ||
						(client?.guilds?.fetch
							? await client.guilds.fetch(guildId).catch(() => null)
							: null);
					if (guild) {
						banSync = await banTracker
							.syncDiscordBans(db.prisma, guild, {
								queueScans: true,
								depth: config.banTriggerDepth,
								config,
							})
							.catch((err) => ({ error: err.message }));
						await audit(
							db.prisma,
							guildId,
							actorId,
							"ban_detection_enable_backfill",
							null,
							banSync,
						).catch(() => {});
					}
				}

				return res.json({ ok: true, config, banSync });
			}

			if (action === "rule-save") {
				const cfg = await altConfig.getConfig(db.prisma, guildId);
				const ruleId = text(body.ruleId, 64);
				const minConfidence = clampInt(body.minConfidence, 0, 0, 100);
				const maxConfidence = clampInt(
					body.maxConfidence,
					Math.min(100, minConfidence + 9),
					minConfidence,
					100,
				);
				const ruleAction = ACTIONS.has(body.ruleAction) ? body.ruleAction : "notify";
				const data = {
					minConfidence,
					maxConfidence,
					action: ruleAction,
					durationMinutes:
						ruleAction === "timeout"
							? clampInt(body.durationMinutes, 60, 1, 40320)
							: null,
					reason: text(body.reason, 500),
					message: text(body.message, 1000),
					notify: bool(body.notify, true),
					log: bool(body.log, true),
					requireReview: bool(body.requireReview, cfg?.requireReview !== false),
					allowIndirect: bool(body.allowIndirect, false),
					allowWeakAlone: bool(body.allowWeakAlone, false),
					enabled: bool(body.enabled, true),
				};

				let rule;
				try {
					if (ruleId) {
						rule = await db.prisma.altEnforcementRule.updateMany({
							where: { id: ruleId, guildId },
							data,
						});
					} else {
						// Create only; a duplicate start confidence becomes a 409.
						rule = await db.prisma.altEnforcementRule.create({
							data: { guildId, ...data },
						});
					}
				} catch (err) {
					if (err?.code === "P2002") {
						return res.status(409).json({
							ok: false,
							error: "another rule already starts at that confidence",
						});
					}
					throw err;
				}
				altConfig.invalidate(guildId);
				return res.json({ ok: true, rule });
			}

			if (action === "rule-remove") {
				const ruleId = text(body.ruleId, 64);
				if (!ruleId) {
					return res.status(400).json({ ok: false, error: "invalid rule" });
				}
				const result = await db.prisma.altEnforcementRule.deleteMany({
					where: { id: ruleId, guildId },
				});
				altConfig.invalidate(guildId);
				return res.json({ ok: true, removed: result.count });
			}

			if (action === "exempt-add") {
				const targetType = String(body.targetType || "");
				const targetId = String(body.targetId || "");
				const scope = SCOPES.has(body.scope) ? body.scope : "all";
				if (!TARGET_TYPES.has(targetType)) {
					return res.status(400).json({ ok: false, error: "invalid target type" });
				}
				if (!altGuard.isSnowflake(targetId)) {
					return res.status(400).json({ ok: false, error: "invalid target" });
				}
				await altConfig.getConfig(db.prisma, guildId);
				const row = await db.prisma.altExemption.upsert({
					where: {
						guildId_targetType_targetId_scope: {
							guildId,
							targetType,
							targetId,
							scope,
						},
					},
					create: {
						guildId,
						targetType,
						targetId,
						scope,
						note: text(body.note, 300),
						createdBy: actorId,
					},
					update: { note: text(body.note, 300) },
				});
				altConfig.invalidate(guildId);
				return res.json({ ok: true, exemption: row });
			}

			if (action === "exempt-remove") {
				const exemptionId = text(body.exemptionId, 64);
				const targetType = String(body.targetType || "");
				const targetId = String(body.targetId || "");
				let result;
				if (exemptionId) {
					result = await db.prisma.altExemption.deleteMany({
						where: { id: exemptionId, guildId },
					});
				} else if (TARGET_TYPES.has(targetType) && altGuard.isSnowflake(targetId)) {
					result = await db.prisma.altExemption.deleteMany({
						where: { guildId, targetType, targetId },
					});
				} else {
					return res.status(400).json({ ok: false, error: "invalid exemption" });
				}
				altConfig.invalidate(guildId);
				return res.json({ ok: true, removed: result.count });
			}

			if (action === "detection-review") {
				const detectionId = text(body.detectionId, 64);
				const status = String(body.status || "");
				if (!detectionId || !REVIEW_STATUS.has(status)) {
					return res.status(400).json({ ok: false, error: "invalid review" });
				}
				const existing = await db.prisma.altDetection.findFirst({
					where: { id: detectionId, guildId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "detection not found" });
				}
				if (existing.status === "actioning") {
					return res.status(409).json({ ok: false, error: "action in progress" });
				}
				if (existing.status === "actioned") {
					return res.status(400).json({ ok: false, error: "detection already actioned" });
				}
				const updated = await db.prisma.altDetection.update({
					where: { id: detectionId },
					data: { status, reviewedBy: actorId, reviewedAt: new Date() },
				});
				await audit(db.prisma, guildId, actorId, `detection_${status}`, existing.targetUserId, {
					detectionId,
				});
				return res.json({ ok: true, detection: updated });
			}

			if (action === "detection-enforce") {
				const detectionId = text(body.detectionId, 64);
				if (!detectionId) {
					return res.status(400).json({ ok: false, error: "invalid detection" });
				}
				const existing = await db.prisma.altDetection.findFirst({
					where: { id: detectionId, guildId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "detection not found" });
				}
				const client = req.app?.locals?.client;
				const guild =
					client?.guilds?.cache?.get(guildId) ||
					(client?.guilds?.fetch
						? await client.guilds.fetch(guildId).catch(() => null)
						: null);
				if (!guild) {
					return res.status(400).json({ ok: false, error: "guild unavailable" });
				}
				const cfg = await altConfig.getConfig(db.prisma, guildId, {
					fresh: true,
				});
				const rule = altConfig.ruleForConfidence(cfg.rules, existing.confidence);
				if (!rule || !enforcer.PUNITIVE.has(rule.action)) {
					return res.status(400).json({
						ok: false,
						error: "no punitive rule matches this confidence",
					});
				}
				const result = await enforcer.applyDetection({
					client,
					prisma: db.prisma,
					guild,
					detection: existing,
					config: cfg,
					rule,
					manual: true,
					reviewerId: actorId,
				});
				if (!result.applied) {
					return res
						.status(400)
						.json({ ok: false, error: result.reason || "enforcement failed" });
				}
				return res.json({ ok: true, applied: result.applied, reason: result.reason });
			}

			if (action === "detection-exempt") {
				const detectionId = text(body.detectionId, 64);
				if (!detectionId) {
					return res.status(400).json({ ok: false, error: "invalid detection" });
				}
				const existing = await db.prisma.altDetection.findFirst({
					where: { id: detectionId, guildId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "detection not found" });
				}
				if (existing.status === "actioning") {
					return res.status(409).json({ ok: false, error: "action in progress" });
				}
				if (existing.status === "actioned") {
					return res.status(400).json({ ok: false, error: "detection already actioned" });
				}
				await altConfig.getConfig(db.prisma, guildId);
				await db.prisma.altExemption.upsert({
					where: {
						guildId_targetType_targetId_scope: {
							guildId,
							targetType: "user",
							targetId: existing.targetUserId,
							scope: "all",
						},
					},
					create: {
						guildId,
						targetType: "user",
						targetId: existing.targetUserId,
						scope: "all",
						note: `Exempted from detection ${detectionId}`,
						createdBy: actorId,
					},
					update: {},
				});
				await db.prisma.altDetection.update({
					where: { id: detectionId },
					data: { status: "exempt", reviewedBy: actorId, reviewedAt: new Date() },
				});
				altConfig.invalidate(guildId);
				await audit(db.prisma, guildId, actorId, "detection_exempt", existing.targetUserId, {
					detectionId,
				});
				return res.json({ ok: true });
			}

			if (action === "sync-discord-bans") {
				const cfg = await altConfig.getConfig(db.prisma, guildId, { fresh: true });
				const client = req.app?.locals?.client;
				const guild =
					client?.guilds?.cache?.get(guildId) ||
					(client?.guilds?.fetch
						? await client.guilds.fetch(guildId).catch(() => null)
						: null);
				if (!guild) {
					return res.status(503).json({
						ok: false,
						error: "bot is not in this server right now",
					});
				}
				const queueScans = body.queueScans !== false;
				const result = await banTracker.syncDiscordBans(db.prisma, guild, {
					queueScans: queueScans && Boolean(cfg.enabled && cfg.banChecksEnabled),
					depth: cfg.banTriggerDepth,
					config: cfg,
				});
				if (result.error && result.total === 0) {
					return res.status(400).json({
						ok: false,
						error: result.error,
					});
				}
				await audit(db.prisma, guildId, actorId, "sync_discord_bans", null, result);
				return res.json({ ok: true, ...result });
			}

			if (action === "retro-scan") {
				const cfg = await altConfig.getConfig(db.prisma, guildId, { fresh: true });
				if (!cfg.retrospectiveEnabled) {
					return res
						.status(400)
						.json({ ok: false, error: "enable retrospective scans first" });
				}
				// Import Discord bans first so retrospective has seeds to scan.
				const client = req.app?.locals?.client;
				const guild =
					client?.guilds?.cache?.get(guildId) ||
					(client?.guilds?.fetch
						? await client.guilds.fetch(guildId).catch(() => null)
						: null);
				if (guild) {
					await banTracker
						.syncDiscordBans(db.prisma, guild, {
							queueScans: false,
							config: cfg,
						})
						.catch(() => null);
				}
				const job = await jobs.enqueue(db.prisma, {
					type: "retro_scan",
					dedupeKey: `retro:${guildId}:${Math.floor(Date.now() / 3600000)}`,
					guildId,
					payload: { guildId, depth: cfg.retroDepth },
				});
				return res.json({ ok: true, queued: Boolean(job) });
			}

			if (action === "purge-user") {
				const userId = String(body.userId || "");
				if (!altGuard.isSnowflake(userId)) {
					return res.status(400).json({ ok: false, error: "invalid user" });
				}
				const relationships = await db.prisma.altRelationship.findMany({
					where: { OR: [{ userAId: userId }, { userBId: userId }] },
					select: { pairKey: true },
				});
				const pairKeys = [...new Set(relationships.map((r) => r.pairKey))];
				const [globalHashes, guildHashes, globalDevices, guildDevices, evidence, observations, account] =
					await Promise.all([
						db.prisma.globalIpAssociation.deleteMany({ where: { userId } }),
						db.prisma.ipAssociation.deleteMany({ where: { guildId, userId } }),
						db.prisma.globalDeviceAssociation
							? db.prisma.globalDeviceAssociation.deleteMany({ where: { userId } })
							: Promise.resolve({ count: 0 }),
						db.prisma.deviceAssociation
							? db.prisma.deviceAssociation.deleteMany({ where: { guildId, userId } })
							: Promise.resolve({ count: 0 }),
						db.prisma.altEvidence.deleteMany({
							where: {
								pairKey: { in: pairKeys },
								type: { in: IP_EVIDENCE },
							},
						}),
						db.prisma.altObservation.deleteMany({ where: { userId } }),
						db.prisma.altAccount.deleteMany({ where: { userId } }),
					]);
				for (const pairKey of pairKeys) {
					const [a, b] = pairKey.split(":");
					await relationshipEngine.recomputePair(db.prisma, a, b).catch(() => {});
				}
				await audit(db.prisma, guildId, actorId, "purge_user", userId, {
					globalHashes: globalHashes.count,
					guildHashes: guildHashes.count,
					globalDevices: globalDevices.count,
					guildDevices: guildDevices.count,
					evidence: evidence.count,
					observations: observations.count,
					account: account.count,
				});
				return res.json({
					ok: true,
					removed: {
						globalHashes: globalHashes.count,
						guildHashes: guildHashes.count,
						evidence: evidence.count,
						observations: observations.count,
						account: account.count,
					},
				});
			}

			if (action === "lookup") {
				const userId = String(body.userId || "");
				if (!altGuard.isSnowflake(userId)) {
					return res.status(400).json({ ok: false, error: "invalid user" });
				}
				const cfg = await altConfig.getConfig(db.prisma, guildId);
				const pairFilter = { OR: [{ userAId: userId }, { userBId: userId }] };
				const allowGlobalIp = Boolean(
					cfg.enabled &&
						cfg.globalIpMatchingEnabled &&
						cfg.useGlobalIpForConfidence,
				);
				const [account, rawRelationships, bans, detections, observations] =
					await Promise.all([
						db.prisma.altAccount.findUnique({ where: { userId } }),
						db.prisma.altRelationship.findMany({
							where: pairFilter,
							orderBy: { confidence: "desc" },
							take: 50,
						}),
						db.prisma.altBan.findMany({
							where: { guildId, userId },
							orderBy: { bannedAt: "desc" },
							take: 20,
						}),
						db.prisma.altDetection.findMany({
							where: {
								guildId,
								OR: [{ targetUserId: userId }, { bannedUserId: userId }],
							},
							orderBy: { createdAt: "desc" },
							take: 20,
						}),
						db.prisma.altObservation.findMany({
							where: { userId, guildId },
							orderBy: { observedAt: "desc" },
							take: 20,
						}),
					]);
				const relationships = rawRelationships
					.map((rel) =>
						relationshipEngine.effectiveRelationship(rel, cfg, {
							allowGlobalIp,
						}),
					)
					.filter(Boolean);
				await audit(db.prisma, guildId, actorId, "lookup", userId, {
					global: allowGlobalIp,
				});
				return res.json({
					ok: true,
					account,
					relationships,
					bans,
					detections,
					observations,
				});
			}

			return res.status(400).json({ ok: false, error: "unknown action" });
		} catch (err) {
			return res.status(500).json({ ok: false, error: err.message });
		}
	},
};
