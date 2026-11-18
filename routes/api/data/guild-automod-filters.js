const db = require("../../../db");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { ensureConfig } = require("../../../lib/automod");
const automod = require("../../../lib/automod");
const automodNative = require("../../../lib/automodNative");
const crosschannel = require("../../../lib/crosschannel");

const CORE = new Set(automod.CORE_FILTER_TYPES);
const IMAGE = new Set(automod.IMAGE_FILTER_TYPES);
const ADVANCED = new Set(automod.ADVANCED_FILTER_TYPES);

function bad(res, error) {
	return res.status(400).json({ ok: false, error });
}

function clamp(value, fallback, min, max) {
	const n = Number.parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function cleanList(value) {
	if (value === undefined) return undefined;
	if (!Array.isArray(value)) return null;
	const entries = value
		.map((entry) => String(entry).trim())
		.filter(Boolean)
		.map((entry) => entry.slice(0, 200))
		.slice(0, 100);
	return [...new Set(entries)];
}

function cleanIds(value) {
	if (value === undefined) return undefined;
	if (!Array.isArray(value)) return null;
	const entries = value
		.map((entry) => String(entry).trim())
		.filter((entry) => /^\d{17,20}$/.test(entry))
		.slice(0, 100);
	return [...new Set(entries)];
}

function filterDefaults(type) {
	if (type === "caps") return { threshold: 10 };
	if (type === "massmention") return { threshold: 5 };
	if (type === "mentions") return { deleteMessage: true };
	if (type === "spam") return { threshold: 5, window: 5 };
	if (type === "crosschannel") return { threshold: 3, window: 4 };
	if (type === "gore") return { threshold: 85 };
	return {};
}

async function nativeGuild(req, guildId) {
	const client = req.app?.locals?.client;
	if (!client?.guilds?.fetch) return null;
	const guild = await client.guilds.fetch(guildId).catch(() => null);
	if (!guild?.autoModerationRules) return null;
	return guild;
}

async function syncMentionRule(req, guildId, filter) {
	const guild = await nativeGuild(req, guildId);
	if (!guild) return;
	const cfg = await db.prisma.automodConfig.findUnique({
		where: { guildId },
	});
	await automodNative.syncMentionRule(db.prisma, guild, filter, cfg);
}

async function deleteMentionRule(req, guildId, filter) {
	const guild = await nativeGuild(req, guildId);
	if (!guild) return;
	await automodNative.deleteMentionRule(db.prisma, guild, filter);
}

module.exports = {
	path: "/api/data/guild-automod-filters",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const {
			guildId,
			action,
			type,
			enabled,
			threshold,
			window,
			whitelisted,
			blacklisted,
			protectedRoleIds,
			allowedRoleIds,
			allowedUserIds,
			punishment,
			punishments,
			punishmentsOverride,
			deleteMessage,
			punishmentDuration,
			offenderRoleId,
			logAttachments,
		} = req.body || {};

		if (!guildId || !action || !type) {
			return bad(res, "missing required fields");
		}
		if (!["add", "toggle", "remove"].includes(action)) {
			return bad(res, "invalid action");
		}

		const filterType = String(type).toLowerCase();
		if (action !== "remove" && ADVANCED.has(filterType)) {
			return bad(res, "This filter is not available yet.");
		}
		if (action !== "remove" && !CORE.has(filterType) && !IMAGE.has(filterType)) {
			return bad(res, "Unknown filter type.");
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
			if (action === "remove") {
				const existing = await db.prisma.automodFilter.findUnique({
					where: {
						configId_type: { configId: guildId, type: filterType },
					},
				});
				if (
					existing &&
					filterType === automodNative.MENTION_FILTER_TYPE
				) {
					await deleteMentionRule(req, guildId, existing);
				}
				await db.prisma.automodFilter.deleteMany({
					where: { configId: guildId, type: filterType },
				});
				return res.json({ ok: true });
			}

			await ensureConfig(db.prisma, guildId);
			const existing = await db.prisma.automodFilter.findUnique({
				where: { configId_type: { configId: guildId, type: filterType } },
			});

			const data = {};
			if (enabled !== undefined) data.enabled = Boolean(enabled);

			const defaults = filterDefaults(filterType);
			if (threshold !== undefined) {
				const minimum =
					filterType === "gore"
						? 50
						: ["caps", "massmention", "spam"].includes(filterType)
							? 2
							: 1;
				const maximum =
					filterType === "crosschannel"
						? 50
						: filterType === "caps"
							? 1000
							: filterType === "gore"
								? 99
								: 100;
				data.threshold = clamp(
					threshold,
					defaults.threshold ?? null,
					minimum,
					maximum,
				);
			} else if (!existing && defaults.threshold !== undefined) {
				data.threshold = defaults.threshold;
			}

			if (window !== undefined) {
				data.window = clamp(window, defaults.window ?? 5, 1, 300);
			} else if (
				!existing &&
				(filterType === "spam" || filterType === "crosschannel")
			) {
				data.window = defaults.window;
			}

			const white = cleanList(whitelisted);
			const black = cleanList(blacklisted);
			if (white === null || black === null) {
				return bad(res, "Whitelist and blacklist must be arrays.");
			}
			if (white !== undefined) data.whitelisted = white;
			if (black !== undefined) data.blacklisted = black;

			const protectedRoles = cleanIds(protectedRoleIds);
			const allowedRoles = cleanIds(allowedRoleIds);
			const allowedUsers = cleanIds(allowedUserIds);
			if (
				protectedRoles === null ||
				allowedRoles === null ||
				allowedUsers === null
			) {
				return bad(res, "Mention role and user IDs must be arrays.");
			}
			if (
				filterType === "mentions" &&
				allowedUsers &&
				allowedUsers.length
			) {
				return bad(
					res,
					"Discord AutoMod cannot exempt individual users. Use an allowed role instead.",
				);
			}
			if (protectedRoles !== undefined) data.protectedRoleIds = protectedRoles;
			if (allowedRoles !== undefined) data.allowedRoleIds = allowedRoles;
			if (allowedUsers !== undefined) data.allowedUserIds = allowedUsers;

			if (punishment !== undefined && punishments !== undefined) {
				return bad(res, "Use punishments or punishment, not both.");
			}

			if (punishments !== undefined) {
				const error = automod.validateActions(punishments);
				if (error) return bad(res, error);
				data.punishments = automod.normalizeActions(punishments);
				data.punishmentsOverride =
					punishmentsOverride !== undefined
						? Boolean(punishmentsOverride)
						: true;
				data.punishment =
					automod.legacyPunishment(
						data.punishments,
						deleteMessage === true,
					) || null;
			} else if (punishment !== undefined) {
				const normalized = String(punishment || "").toLowerCase();
				if (normalized === "delete") {
					data.punishments = [];
					data.punishmentsOverride = true;
					data.deleteMessage = true;
					data.punishment = "delete";
				} else if (automod.MEMBER_ACTIONS.includes(normalized)) {
					data.punishments = [normalized];
					data.punishmentsOverride = true;
					data.punishment = normalized;
				} else {
					return bad(res, `Unknown punishment: ${punishment}`);
				}
			}

			if (punishmentsOverride !== undefined && punishments === undefined) {
				data.punishmentsOverride = Boolean(punishmentsOverride);
			}

			if (deleteMessage !== undefined) {
				data.deleteMessage =
					deleteMessage === null ? null : Boolean(deleteMessage);
			}

			if (punishmentDuration !== undefined) {
				if (punishmentDuration === null || punishmentDuration === "") {
					data.punishmentDuration = null;
				} else {
					const duration = Number(punishmentDuration);
					if (
						!Number.isInteger(duration) ||
						duration < 0 ||
						duration > 2419200
					) {
						return bad(res, "Timeout duration must be 0-2419200 seconds.");
					}
					data.punishmentDuration = duration;
				}
			}

			if (offenderRoleId !== undefined) {
				if (
					offenderRoleId !== null &&
					!/^\d{17,20}$/.test(String(offenderRoleId))
				) {
					return bad(res, "Invalid offender role.");
				}
				data.offenderRoleId = offenderRoleId || null;
			}

			if (logAttachments !== undefined) {
				data.logAttachments = Boolean(logAttachments);
			}

			const effectiveEnabled = data.enabled ?? existing?.enabled ?? false;
			const effectiveBlacklist =
				data.blacklisted ?? existing?.blacklisted ?? [];
			if (
				filterType === "keyword" &&
				effectiveEnabled &&
				effectiveBlacklist.length === 0
			) {
				return bad(res, "Add at least one keyword before enabling this filter.");
			}

			const effectiveProtectedRoles =
				data.protectedRoleIds ?? existing?.protectedRoleIds ?? [];
			const effectiveAllowedRoles =
				data.allowedRoleIds ?? existing?.allowedRoleIds ?? [];
			if (
				filterType === "mentions" &&
				effectiveProtectedRoles.length >
					automodNative.MAX_PROTECTED_ROLES
			) {
				return bad(
					res,
					`Discord AutoMod supports up to ${automodNative.MAX_PROTECTED_ROLES} protected roles.`,
				);
			}
			if (
				filterType === "mentions" &&
				effectiveAllowedRoles.length > automodNative.MAX_EXEMPT_ROLES
			) {
				return bad(
					res,
					`Discord AutoMod supports up to ${automodNative.MAX_EXEMPT_ROLES} allowed roles.`,
				);
			}
			if (
				filterType === "mentions" &&
				effectiveEnabled &&
				effectiveProtectedRoles.length === 0
			) {
				return bad(
					res,
					"Add at least one protected role before enabling this filter.",
				);
			}

			const createBase = {
				configId: guildId,
				type: filterType,
				...filterDefaults(filterType),
				...(filterType === "crosschannel"
					? crosschannel.defaultsForCreate(data)
					: { enabled: false }),
			};
			const result = await db.prisma.automodFilter.upsert({
				where: { configId_type: { configId: guildId, type: filterType } },
				create: { ...createBase, ...data },
				update: data,
			});

			if (filterType === "crosschannel" && data.enabled === true) {
				await db.prisma.automodConfig.update({
					where: { guildId },
					data: { enabled: true },
				});
			}

			if (filterType === automodNative.MENTION_FILTER_TYPE) {
				await syncMentionRule(req, guildId, result);
			}

			return res.json({ ok: true, filter: result });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
