const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const altGuard = require("../../../lib/altGuard");
const { syncPanel } = require("../../../lib/verifyPanel");
const verifySetup = require("../../../lib/verifySetup");

const TARGET_TYPES = new Set(["user", "role"]);
const REVIEW_STATUS = new Set(["dismissed", "reviewed"]);

module.exports = {
	path: "/api/data/guild-altguard",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const body = req.body || {};
		const { guildId, action } = body;
		if (!guildId || !action) {
			return res
				.status(400)
				.json({ ok: false, error: "missing required fields" });
		}

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		try {
			if (action === "save") {
				const data = altGuard.buildConfigData(body);
				const seed = await altGuard.legacyDefaults(db.prisma, guildId);
				const config = await db.prisma.altGuardConfig.upsert({
					where: { guildId },
					create: { guildId, ...seed, ...data },
					update: data,
					include: { exemptions: true },
				});
				altGuard.invalidateGuild(guildId);

				let panel = null;
				const client = req.app?.locals?.client;
				if (
					client &&
					config.verifyChannelId &&
					config.enabled &&
					config.verificationEnabled
				) {
					panel = await syncPanel(client, guildId, config).catch((err) => ({
						ok: false,
						error: err?.message || "could not update the panel",
					}));
					if (panel?.ok) altGuard.invalidateGuild(guildId);
				}

				return res.json({ ok: true, config, panel });
			}

			if (
				action === "setup-role" ||
				action === "setup-channel" ||
				action === "setup-all"
			) {
				const client = req.app?.locals?.client;
				if (!client) {
					return res
						.status(400)
						.json({ ok: false, error: "bot client unavailable" });
				}
				const guild = await client.guilds
					.fetch(guildId)
					.catch(() => null);
				if (!guild) {
					return res
						.status(400)
						.json({ ok: false, error: "server unavailable" });
				}
				const cfg = await altGuard.ensureConfig(db.prisma, guildId);

				try {
					if (action === "setup-role") {
						const { role } = await verifySetup.ensureVerifiedRole(
							guild,
							cfg.verifyRoleId,
						);
						const config = await db.prisma.altGuardConfig.update({
							where: { guildId },
							data: { verifyRoleId: role.id },
							include: { exemptions: true },
						});
						altGuard.invalidateGuild(guildId);
						return res.json({ ok: true, roleId: role.id, config });
					}

					if (action === "setup-channel") {
						const { channel } = await verifySetup.ensureVerifyChannel(
							guild,
							cfg.verifyChannelId,
							cfg.verifyRoleId,
						);
						const config = await db.prisma.altGuardConfig.update({
							where: { guildId },
							data: { verifyChannelId: channel.id },
							include: { exemptions: true },
						});
						altGuard.invalidateGuild(guildId);
						return res.json({ ok: true, channelId: channel.id, config });
					}

					const result = await verifySetup.autoSetup(guild, {
						roleId: cfg.verifyRoleId,
						channelId: cfg.verifyChannelId,
					});
					const config = await db.prisma.altGuardConfig.update({
						where: { guildId },
						data: {
							verifyRoleId: result.role.id,
							verifyChannelId: result.channel.id,
							enabled: true,
							verificationEnabled: true,
						},
						include: { exemptions: true },
					});
					altGuard.invalidateGuild(guildId);
					const panel = await syncPanel(client, guildId, config).catch(
						() => null,
					);
					const warnings = [...(result.warnings || [])];
					if (!panel?.ok) {
						warnings.push(
							panel?.error
								? `Verification panel: ${panel.error}`
								: "The panel could not be posted. Use Post / update panel to try again.",
						);
					}
					return res.json({
						ok: true,
						roleId: result.role.id,
						channelId: result.channel.id,
						warnings,
						config,
						panel,
					});
				} catch (err) {
					return res.status(400).json({
						ok: false,
						error: err?.message || "verification setup failed",
					});
				}
			}

			if (action === "panel-post") {
				const config = await altGuard.ensureConfig(db.prisma, guildId);
				const client = req.app?.locals?.client;
				if (!client) {
					return res
						.status(400)
						.json({ ok: false, error: "bot client unavailable" });
				}
				const result = await syncPanel(client, guildId, config);
				if (!result.ok) {
					return res.status(400).json({ ok: false, error: result.error });
				}
				altGuard.invalidateGuild(guildId);
				return res.json({ ok: true, messageId: result.messageId });
			}

			if (action === "exempt-add") {
				const targetType = String(body.targetType || "");
				const targetId = String(body.targetId || "");
				if (!TARGET_TYPES.has(targetType)) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid target type" });
				}
				if (!altGuard.isSnowflake(targetId)) {
					return res.status(400).json({ ok: false, error: "invalid target" });
				}
				// Exemptions reference the config row, which may not exist yet.
				await altGuard.ensureConfig(db.prisma, guildId);
				const row = await db.prisma.altGuardExemption.upsert({
					where: {
						guildId_targetType_targetId: { guildId, targetType, targetId },
					},
					create: { guildId, targetType, targetId },
					update: {},
				});
				altGuard.invalidateGuild(guildId);
				return res.json({ ok: true, exemption: row });
			}

			if (action === "exempt-remove") {
				const targetType = String(body.targetType || "");
				const targetId = String(body.targetId || "");
				if (!TARGET_TYPES.has(targetType) || !altGuard.isSnowflake(targetId)) {
					return res.status(400).json({ ok: false, error: "invalid target" });
				}
				const result = await db.prisma.altGuardExemption.deleteMany({
					where: { guildId, targetType, targetId },
				});
				altGuard.invalidateGuild(guildId);
				return res.json({ ok: true, removed: result.count });
			}

			if (action === "flag-review") {
				const flagId = String(body.flagId || "");
				const status = String(body.status || "");
				if (!flagId || !REVIEW_STATUS.has(status)) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid review request" });
				}
				const existing = await db.prisma.altFlag.findFirst({
					where: { id: flagId, guildId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "flag not found" });
				}
				const flag = await db.prisma.altFlag.update({
					where: { id: existing.id },
					data: {
						status,
						reviewedBy: req.session.user.id,
						reviewedAt: new Date(),
					},
				});
				return res.json({ ok: true, flag });
			}

			if (action === "flag-action") {
				const flagId = String(body.flagId || "");
				const act = String(body.punishment || "");
				const allowed = ["warn", "timeout", "kick", "ban"];
				if (!flagId || !allowed.includes(act)) {
					return res
						.status(400)
						.json({ ok: false, error: "invalid action request" });
				}
				const existing = await db.prisma.altFlag.findFirst({
					where: { id: flagId, guildId },
				});
				if (!existing) {
					return res.status(404).json({ ok: false, error: "flag not found" });
				}
				if (existing.status !== "pending") {
					return res
						.status(409)
						.json({ ok: false, error: "flag is already resolved" });
				}

				const client = req.app?.locals?.client;
				const guild = client?.guilds
					? await client.guilds.fetch(guildId).catch(() => null)
					: null;
				if (!guild) {
					return res
						.status(503)
						.json({ ok: false, error: "server unavailable" });
				}
				const member = await guild.members
					.fetch(existing.userId)
					.catch(() => null);
				if (!member) {
					return res
						.status(404)
						.json({ ok: false, error: "member is no longer in this server" });
				}
				const cfg = await altGuard.ensureConfig(db.prisma, guildId);
				const reason = "Alt-guard: confirmed alternate account";

				// Claim the flag so a double submit cannot apply the action twice.
				const claimed = await db.prisma.altFlag.updateMany({
					where: { id: existing.id, status: "pending" },
					data: {
						status: "actioned",
						actionTaken: act,
						reviewedBy: req.session.user.id,
						reviewedAt: new Date(),
					},
				});
				if (!claimed?.count) {
					return res
						.status(409)
						.json({ ok: false, error: "flag is already resolved" });
				}

				try {
					if (act === "timeout") {
						await member.timeout(
							(cfg.altAutoActionDuration || 3600) * 1000,
							reason,
						);
					} else if (act === "kick") {
						await member.kick(reason);
					} else if (act === "ban") {
						await member.ban({ reason });
					} else {
						await member.send({ content: reason });
					}
				} catch (err) {
					console.error(err);
					await db.prisma.altFlag.updateMany({
						where: { id: existing.id, status: "actioned" },
						data: {
							status: "pending",
							actionTaken: null,
							reviewedBy: null,
							reviewedAt: null,
						},
					});
					return res.status(400).json({
						ok: false,
						error: `Could not ${act} this member: ${err?.message || "unknown error"}`,
					});
				}

				const flag = await db.prisma.altFlag.findFirst({
					where: { id: existing.id, guildId },
				});
				return res.json({ ok: true, flag });
			}

			if (action === "purge-user") {
				const userId = String(body.userId || "");
				if (!altGuard.isSnowflake(userId)) {
					return res.status(400).json({ ok: false, error: "invalid user" });
				}
				const assocs = await db.prisma.ipAssociation.findMany({
					where: { guildId, userId },
					select: { ipHash: true },
				});
				const hashes = [...new Set(assocs.map((a) => a.ipHash))];
				const ops = [
					db.prisma.memberVerification.deleteMany({ where: { guildId, userId } }),
					db.prisma.ipAssociation.deleteMany({ where: { guildId, userId } }),
					db.prisma.altFlag.deleteMany({ where: { guildId, userId } }),
					db.prisma.verificationLog.deleteMany({ where: { guildId, userId } }),
				];
				if (db.prisma.deviceAssociation) {
					ops.push(
						db.prisma.deviceAssociation.deleteMany({ where: { guildId, userId } }),
					);
				}
				if (hashes.length) {
					ops.push(
						db.prisma.ipLookupCache.deleteMany({
							where: { guildId, ipHash: { in: hashes } },
						}),
					);
				}
				await db.prisma.$transaction(ops);
				return res.json({ ok: true });
			}

			if (action === "purge-guild") {
				const ops = [
					db.prisma.memberVerification.deleteMany({ where: { guildId } }),
					db.prisma.ipAssociation.deleteMany({ where: { guildId } }),
					db.prisma.altFlag.deleteMany({ where: { guildId } }),
					db.prisma.verificationLog.deleteMany({ where: { guildId } }),
					db.prisma.ipLookupCache.deleteMany({ where: { guildId } }),
				];
				if (db.prisma.deviceAssociation) {
					ops.push(db.prisma.deviceAssociation.deleteMany({ where: { guildId } }));
				}
				await db.prisma.$transaction(ops);
				return res.json({ ok: true });
			}

			return res.status(400).json({ ok: false, error: "invalid action" });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
