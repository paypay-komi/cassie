const db = require("../../db");
const altGuard = require("../../lib/altGuard");
const altDetect = require("../../lib/altDetect");
const altConfig = require("../../lib/alt/config");
const globalHash = require("../../lib/alt/globalHash");
const relationshipEngine = require("../../lib/alt/relationshipEngine");
const browserFingerprint = require("../../lib/browserFingerprint");
const verifyBind = require("../../lib/verifyBind");
const verifySignals = require("../../lib/verifySignals");
const householdScore = require("../../lib/householdScore");
const ipIntel = require("../../lib/ipIntel");
const { verifyToken, buildVerifyUrl } = require("../../lib/verifyToken");
const { getLogger } = require("../../lib/logger");

const log = getLogger("AltGuardVerify");

async function applyRoles(client, guildId, userId, addId, removeId) {
	try {
		const guild = await client.guilds.fetch(guildId).catch(() => null);
		if (!guild) return { ok: false, error: "guild_unavailable" };
		const member = await guild.members.fetch(userId).catch(() => null);
		if (!member) return { ok: false, error: "member_unavailable" };
		if (addId) await member.roles.add(addId, "Alt-guard: verified");
		if (removeId)
			await member.roles.remove(removeId, "Alt-guard: verified").catch(() => {});
		return { ok: true, error: null };
	} catch (err) {
		log.warn?.(`role update failed for ${userId}: ${err.message}`);
		return { ok: false, error: err?.message || String(err) };
	}
}

function confidenceLabel(score) {
	if (score >= 80) return "high";
	if (score >= 50) return "medium";
	return "low";
}

function vpnErrorMessage(cfg, finalAction, classification = "vpn") {
	const bases = {
		vpn: "A VPN was detected. Turn it off and verify again.",
		proxy: "A proxy was detected. Turn it off and verify again.",
		tor: "A Tor connection was detected. Use a normal connection and verify again.",
		hosting:
			"This looks like a datacenter / hosting network, not a normal home or phone connection. Try mobile data or home wifi and verify again.",
	};
	const base = bases[classification] || bases.vpn;
	if (!finalAction) return base;
	const map = {
		warn: "You have been warned.",
		require_verification: "Please disable it and try again.",
		timeout: "You have been timed out.",
		kick: "You have been removed from the server.",
		ban: "You have been banned.",
	};
	return `${base} ${map[finalAction] || ""}`.trim();
}

async function notifyVpn(client, guildId, userId, cfg) {
	if (!client || cfg.vpnNotifyUser === false) return;
	try {
		const guild = await client.guilds.fetch(guildId).catch(() => null);
		const member = guild
			? await guild.members.fetch(userId).catch(() => null)
			: null;
		if (!member) return;
		const text = altGuard.messageFor(cfg, "vpnNotifyMessage", {
			guild: guild?.name || "this server",
			// The retry link lasts as long as the retry window.
			link: buildVerifyUrl(
				guildId,
				userId,
				(cfg.vpnRetryTtlMinutes || 30) * 60 * 1000,
			),
		});
		await member.send({ content: text }).catch(() => {});
	} catch (err) {
		log.warn?.(`vpn notify failed for ${userId}: ${err.message}`);
	}
}

async function applyVpnAction(client, guildId, userId, action, cfg) {
	if (!client) return;
	try {
		const guild = await client.guilds.fetch(guildId).catch(() => null);
		const member = guild
			? await guild.members.fetch(userId).catch(() => null)
			: null;
		if (!member) return;
		const reason = "Alt-guard: VPN/proxy detected";
		if (action === "timeout") {
			await member
				.timeout((cfg.vpnTimeoutSeconds || 3600) * 1000, reason)
				.catch(() => {});
		} else if (action === "kick") {
			await member.kick(reason).catch(() => {});
		} else if (action === "ban") {
			await member.ban({ reason }).catch(() => {});
		}
	} catch (err) {
		log.warn?.(`vpn action ${action} failed for ${userId}: ${err.message}`);
	}
}

async function notifyAlt(client, guildId, userId, cfg) {
	if (!client || cfg.altNotifyUser === false) return;
	try {
		const guild = await client.guilds.fetch(guildId).catch(() => null);
		const member = guild
			? await guild.members.fetch(userId).catch(() => null)
			: null;
		if (!member) return;
		const text = altGuard.messageFor(cfg, "altNotifyMessage", {
			guild: guild?.name || "this server",
		});
		await member.send({ content: text }).catch(() => {});
	} catch (err) {
		log.warn?.(`alt notify failed for ${userId}: ${err.message}`);
	}
}

async function applyAltAction(client, guildId, userId, action, cfg) {
	if (!client || !action || action === "none") return;
	try {
		const guild = await client.guilds.fetch(guildId).catch(() => null);
		const member = guild
			? await guild.members.fetch(userId).catch(() => null)
			: null;
		if (!member) return;
		const reason = "Alt-guard: possible alternate account";
		if (action === "timeout") {
			await member
				.timeout((cfg.altAutoActionDuration || 3600) * 1000, reason)
				.catch(() => {});
		} else if (action === "kick") {
			await member.kick(reason).catch(() => {});
		} else if (action === "ban") {
			await member.ban({ reason }).catch(() => {});
		} else if (action === "warn") {
			await member.send({ content: reason }).catch(() => {});
		}
	} catch (err) {
		log.warn?.(`alt action ${action} failed for ${userId}: ${err.message}`);
	}
}

module.exports = {
	path: "/api/verify",
	method: "post",

	handler: async (req, res) => {
		const body = req.body || {};
		const verified = verifyToken(body.token);
		if (!verified) {
			return res.status(401).json({
				ok: false,
				code: "expired_link",
				error: "This verification link is invalid or has expired. Ask for a new one in the server.",
			});
		}

		const { guildId, userId } = verified;
		const client = req.app?.locals?.client;

		try {
			const cfg = await altGuard.getConfig(db.prisma, guildId);
			if (!cfg?.enabled || !cfg.verificationEnabled) {
				return res.status(400).json({
					ok: false,
					code: "not_active",
					error: "Verification isn't currently active on this server.",
				});
			}
			const altCfg = await altConfig
				.getConfig(db.prisma, guildId)
				.catch(() => null);

			const clientIp = altGuard.getClientIp(req);
			const ipHash = altGuard.hashIp(guildId, clientIp);
			if (!ipHash) {
				return res.status(400).json({
					ok: false,
					code: "no_connection",
					error: "Could not read your connection. Try again from another network.",
				});
			}

			// Session bind is best-effort (Cloudflare / cookie quirks). Never block verify.
			const bindResult = await verifyBind
				.consumeBind(db.prisma, {
					bindId: body.bindId,
					nonce: body.nonce,
					guildId,
					userId,
					req,
					ipHash,
				})
				.catch((err) => {
					log.warn?.(`verify bind consume failed: ${err.message}`);
					return { ok: true, softMismatch: { bindSkipped: true } };
				});

			const subnetEnabled = altCfg
				? altCfg.subnetEnabled !== false
				: Boolean(cfg.subnetMatching);
			const subnetHash = subnetEnabled
				? altGuard.hashSubnet(guildId, altGuard.subnetOf(clientIp))
				: null;

			const now = new Date();

			// Detection always runs locally on the bot host (built-in lists +
			// ASN/hosting checks). No third-party API keys are involved.
			let classification = {
				classification: "unknown",
				confidence: 0,
				source: "local",
				asn: null,
			};
			if (cfg.vpnDetectionEnabled) {
				classification = await ipIntel.lookup({
					prisma: db.prisma,
					guildId,
					ip: clientIp,
					ipHash,
					provider: "local",
				});
			}
			// Strict mode also blocks datacenter/hosting connections, which is
			// what catches rotating VPN exits that are not on public VPN lists.
			// Mobile clients skip hosting-only blocks (carrier CGNAT false positives).
			const strict =
				String(process.env.ALTGUARD_VPN_STRICT || "true") !== "false";
			const mobileClient = ipIntel.isLikelyMobileClient(req);
			const verdict = ipIntel.evaluate(classification, {
				minConfidence: cfg.vpnConfidenceMin,
				strict,
				mobile: mobileClient,
			});
			const detected = verdict.flagged;
			const enforce = cfg.vpnEnforcementMode === "enforce";
			const unknownPolicy = cfg.unknownPolicy || "allow";

			if (cfg.vpnDetectionEnabled && verdict.unknown && unknownPolicy === "hold") {
				return res.status(400).json({
					ok: false,
					code: "connection_check_failed",
					error:
						"Could not check your connection right now. Try again in a moment.",
				});
			}
			if (cfg.vpnDetectionEnabled && verdict.unknown && unknownPolicy === "flag") {
				await db.prisma.verificationLog
					.create({
						data: {
							guildId,
							userId,
							type: "vpn",
							classification: "unknown",
							confidence: confidenceLabel(classification.confidence),
							confidenceScore: classification.confidence,
							actionTaken: "review",
							reviewRequired: true,
						},
					})
					.catch(() => {});
			}

			if (enforce && detected) {
				const existing = await db.prisma.memberVerification.findUnique({
					where: { guildId_userId: { guildId, userId } },
				});
				const attempts = altGuard.nextVpnAttempt(existing, cfg, now);
				const exhausted = attempts >= (cfg.vpnMaxAttempts || 3);
				const finalAction = exhausted ? cfg.vpnAction || "warn" : null;

				await db.prisma.memberVerification.upsert({
					where: { guildId_userId: { guildId, userId } },
					create: {
						guildId,
						userId,
						status: "blocked",
						failedAttempts: attempts,
						lastAttemptAt: now,
						lastResult: classification,
						
					},
					update: {
						status: "blocked",
						failedAttempts: attempts,
						lastAttemptAt: now,
						lastResult: classification,
						
					},
				});

				await db.prisma.verificationLog
					.create({
						data: {
							guildId,
							userId,
							type: "vpn",
							classification: classification.classification,
							confidence: confidenceLabel(classification.confidence),
							confidenceScore: classification.confidence,
							actionTaken: finalAction || "retry",
							reviewRequired: true,
						},
					})
					.catch(() => {});

				await notifyVpn(client, guildId, userId, cfg);
				if (finalAction) {
					await applyVpnAction(client, guildId, userId, finalAction, cfg);
				}

				const vpnCode =
					classification.classification === "tor"
						? "tor_blocked"
						: classification.classification === "hosting"
							? "hosting_blocked"
							: classification.classification === "proxy"
								? "proxy_blocked"
								: "vpn_blocked";
				return res.status(400).json({
					ok: false,
					code: vpnCode,
					error: vpnErrorMessage(
						cfg,
						finalAction,
						classification.classification,
					),
				});
			}

			await db.prisma.memberVerification.upsert({
				where: { guildId_userId: { guildId, userId } },
				create: {
					guildId,
					userId,
					status: "verified",
					verifiedAt: now,
					lastAttemptAt: now,
					
					lastResult: classification,
				},
				update: {
					status: "verified",
					verifiedAt: now,
					lastAttemptAt: now,
					failedAttempts: 0,
					
					lastResult: classification,
				},
			});

			await db.prisma.ipAssociation.upsert({
				where: { guildId_userId_ipHash: { guildId, userId, ipHash } },
				create: { guildId, userId, ipHash, subnetHash },
				update: { lastSeenAt: now, subnetHash },
			});

			// Always try ASN for hashed evidence even when VPN checks are off.
			if (!classification.asn && String(process.env.ALTGUARD_ASN_LOOKUP || "true") !== "false") {
				const asnInfo = await Promise.race([
					ipIntel.lookupAsn(clientIp).catch(() => null),
					new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
				]);
				if (asnInfo?.asn) classification.asn = asnInfo.asn;
			}

			// Browser/device digests: client sends digests only; we HMAC again.
			let fp;
			try {
				fp = browserFingerprint.hashAll(guildId, body.fingerprint || {}, req, {
					asn: classification.asn,
				});
			} catch (err) {
				log.warn?.(`fingerprint hash failed: ${err.message}`);
				fp = {
					signals: {},
					hashVersion: browserFingerprint.currentHashVersion(),
					deviceHash: null,
					browserHash: null,
					softHash: null,
					behaviorHash: null,
					tlsHash: null,
					asnHash: null,
					globalDeviceHash: null,
				};
			}
			if (fp.deviceHash && db.prisma.deviceAssociation) {
				await db.prisma.deviceAssociation
					.upsert({
						where: {
							guildId_userId_deviceHash: {
								guildId,
								userId,
								deviceHash: fp.deviceHash,
							},
						},
						create: {
							guildId,
							userId,
							deviceHash: fp.deviceHash,
							browserHash: fp.browserHash,
							softHash: fp.softHash,
							behaviorHash: fp.behaviorHash,
							tlsHash: fp.tlsHash,
							asnHash: fp.asnHash,
							hashVersion: fp.hashVersion,
						},
						update: {
							lastSeenAt: now,
							browserHash: fp.browserHash,
							softHash: fp.softHash,
							behaviorHash: fp.behaviorHash,
							tlsHash: fp.tlsHash,
							asnHash: fp.asnHash,
						},
					})
					.catch((err) => {
						log.warn?.(`device association upsert failed: ${err.message}`);
					});
			}
			if (fp.globalDeviceHash && db.prisma.globalDeviceAssociation) {
				await db.prisma.globalDeviceAssociation
					.upsert({
						where: {
							userId_globalDeviceHash_hashVersion: {
								userId,
								globalDeviceHash: fp.globalDeviceHash,
								hashVersion: fp.hashVersion,
							},
						},
						create: {
							userId,
							globalDeviceHash: fp.globalDeviceHash,
							hashVersion: fp.hashVersion,
						},
						update: { lastSeenAt: now },
					})
					.catch(() => {});
			}

			// The global hash is collected on every successful verification.
			// Using it for cross-server evidence is opt-in per guild.
			const globalSecret = globalHash.ensureSecret();
			const globalVersion = globalHash.currentVersion();
			const globalHashValue = globalHash.hashGlobal(clientIp, globalVersion);
			if (globalHashValue) {
				await db.prisma.globalIpAssociation
					.upsert({
						where: {
							userId_globalHash_hashVersion: {
								userId,
								globalHash: globalHashValue,
								hashVersion: globalVersion,
							},
						},
						create: {
							userId,
							globalHash: globalHashValue,
							hashVersion: globalVersion,
						},
						update: { lastSeenAt: now },
					})
					.catch(() => {});
			}
			const accountAgeDays = verifySignals.snowflakeAgeDays(userId);
			await relationshipEngine
				.recordObservation(db.prisma, {
					userId,
					guildId,
					type: "verification",
					source: "verify",
					globalHashVersion: globalSecret?.version || globalVersion,
					metadata: {
						accountAgeDays:
							accountAgeDays == null ? null : Math.round(accountAgeDays * 10) / 10,
						bindSoft: bindResult.softMismatch || null,
					},
				})
				.catch(() => {});

			if (altCfg?.enabled && altCfg.guildIpEnabled !== false) {
				const guildMatches = await db.prisma.ipAssociation
					.findMany({
						where: { guildId, ipHash, userId: { not: userId } },
						select: { userId: true },
					})
					.catch((err) => {
							log.warn?.(`database query failed: ${err.message}`);
							return [];
						});
				for (const row of guildMatches) {
					await relationshipEngine
						.recordEvidence(db.prisma, {
							userAId: userId,
							userBId: row.userId,
							type: "guild_ip",
							weight: altCfg.guildIpWeight,
							guildId,
							source: "verify",
						})
						.catch(() => {});
				}
				if (subnetEnabled && subnetHash) {
					const subnetMatches = await db.prisma.ipAssociation
						.findMany({
							where: { guildId, subnetHash, userId: { not: userId } },
							select: { userId: true },
						})
						.catch((err) => {
							log.warn?.(`database query failed: ${err.message}`);
							return [];
						});
					for (const row of subnetMatches) {
						await relationshipEngine
							.recordEvidence(db.prisma, {
								userAId: userId,
								userBId: row.userId,
								type: "subnet",
								weight: altCfg.subnetWeight,
								guildId,
								source: "verify",
							})
							.catch(() => {});
					}
				}
			}

			if (altCfg?.enabled && altCfg.globalIpMatchingEnabled && altCfg.globalIpEnabled !== false && globalHashValue) {
				const seen = new Set();
				for (const { version, hash } of globalHash.hashGlobalAllVersions(clientIp)) {
					const rows = await db.prisma.globalIpAssociation
						.findMany({
							where: {
								globalHash: hash,
								hashVersion: version,
								userId: { not: userId },
							},
							select: { userId: true },
						})
						.catch((err) => {
							log.warn?.(`database query failed: ${err.message}`);
							return [];
						});
					for (const row of rows) {
						if (seen.has(row.userId)) continue;
						seen.add(row.userId);
						await relationshipEngine
							.recordEvidence(db.prisma, {
								userAId: userId,
								userBId: row.userId,
								type: "global_ip",
								weight: altCfg.globalIpWeight,
								guildId,
								source: "verify",
								metadata: { hashVersion: version },
							})
							.catch(() => {});
					}
				}
			}

			const advanced = await verifySignals
				.recordAdvancedEvidence(db.prisma, {
					guildId,
					userId,
					altCfg,
					fp,
					ipHash,
					subnetHash,
					classification,
				})
				.catch((err) => {
					log.warn?.(`advanced evidence failed: ${err.message}`);
					return { breakdown: [], accountAgeDays: accountAgeDays };
				});

			if (
				altCfg?.enabled &&
				altCfg.globalIpMatchingEnabled &&
				altCfg.deviceFpEnabled !== false &&
				fp.globalDeviceHash &&
				db.prisma.globalDeviceAssociation
			) {
				const devicePeers = await db.prisma.globalDeviceAssociation
					.findMany({
						where: {
							globalDeviceHash: fp.globalDeviceHash,
							hashVersion: fp.hashVersion,
							userId: { not: userId },
						},
						select: { userId: true },
					})
					.catch((err) => {
						log.warn?.(`global device match failed: ${err.message}`);
						return [];
					});
				for (const row of devicePeers) {
					await relationshipEngine
						.recordEvidence(db.prisma, {
							userAId: userId,
							userBId: row.userId,
							type: "device_fp",
							weight: altCfg.deviceFpWeight,
							guildId,
							source: "verify",
							metadata: { scope: "global", hashVersion: fp.hashVersion },
						})
						.catch(() => {});
				}
			}

			await db.prisma.verificationLog
				.create({
					data: {
						guildId,
						userId,
						type: detected ? "vpn" : "verified",
						classification: classification.classification,
						confidence: confidenceLabel(classification.confidence),
						confidenceScore: classification.confidence,
						reviewRequired: detected,
					},
				})
				.catch(() => {});

			if (cfg.altDetectionEnabled) {
				const alt = await altDetect.checkAlts({
					prisma: db.prisma,
					guildId,
					userId,
					ipHash,
					subnetHash,
					deviceHash: fp.deviceHash,
					browserHash: fp.browserHash,
					cfg,
				});
				if (alt.flagged) {
					let confidenceScore = alt.confidence;
					if (altCfg?.accountAgeEnabled !== false && advanced?.accountAgeDays != null) {
						for (const peerId of alt.matchedUserIds || []) {
							confidenceScore = householdScore.youngAccountBoost({
								accountAgeDaysA: advanced.accountAgeDays,
								accountAgeDaysB: verifySignals.snowflakeAgeDays(peerId),
								baseConfidence: confidenceScore,
								thresholdDays: advanced.accountAgeDaysMax,
								boost: advanced.accountAgeBoost,
							});
						}
					}
					const breakdown = [
						...(advanced?.breakdown || []),
						{
							type: alt.matchType || "exact",
							weight: confidenceScore,
							label: `Legacy match (${alt.matchType || "exact"})`,
						},
					];
					await db.prisma.altFlag
						.create({
							data: {
								guildId,
								ipHash: alt.ipHash || ipHash,
								userId,
								matchedUserIds: alt.matchedUserIds,
								accountCount: alt.accountCount,
								confidence: confidenceLabel(confidenceScore),
								matchType: alt.matchType || null,
								evidenceBreakdown: breakdown,
								status: "pending",
							},
						})
						.catch(() => {});
					await db.prisma.verificationLog
						.create({
							data: {
								guildId,
								userId,
								type: "alt",
								confidence: confidenceLabel(confidenceScore),
								confidenceScore,
								accountCount: alt.accountCount,
								reviewRequired: true,
							},
						})
						.catch(() => {});
					await notifyAlt(client, guildId, userId, cfg);
					if (cfg.altAutoAction && cfg.altAutoAction !== "none") {
						await applyAltAction(client, guildId, userId, cfg.altAutoAction, cfg);
					}
				}
			}

			let roleResult = { ok: true, error: null };
			if (client) {
				roleResult = await applyRoles(
					client,
					guildId,
					userId,
					cfg.verifyRoleId,
					cfg.unverifiedRoleId,
				);
			}

			return res.json({
				ok: true,
				verified: true,
				roleApplied: roleResult.ok,
				warning: roleResult.ok
					? undefined
					: "Your verification was saved, but the verified role could not be applied. Ask a moderator to check the bot's role permissions (Manage Roles, and the bot's role must be above the verified role).",
			});
		} catch (err) {
			log.error?.(err.stack || String(err));
			return res.status(500).json({
				ok: false,
				code: "internal_error",
				error: "Something went wrong on Cassie's side. Try again in a moment, or ask a mod if it keeps happening.",
			});
		}
	},
};
