const { userMention } = require("discord.js");
const { ensureGuildData, templateMap } = require("./config");
const { baseState, planTransition } = require("./state");
const { buildContext } = require("./placeholders");
const {
	evaluateRewards,
	removeExpiredMilestoneRoles,
	retryFailures,
} = require("./rewards");
const {
	rewardLines,
	sendNotification,
	sendAdminAlert,
} = require("./notifications");
const { claimEvent, updateEvent } = require("./audit");
const { RULE_STATUS } = require("./constants");
const { getLogger } = require("../logger");

const log = getLogger("Boosts");

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function stateError(state, errors) {
	const message = errors.filter(Boolean).join("; ").slice(0, 1000);
	if (!message) return null;
	return {
		lastError: message,
		needsReconcile: true,
	};
}

function retrySummary(retry) {
	return {
		retried: retry.retried || 0,
		errors: retry.errors || [],
		notificationsSent: retry.notifications?.length || 0,
	};
}

async function fetchMemberSafe(guild, userId) {
	try {
		const member = await guild.members.fetch(userId);
		if (!member) return { member: null, missing: true, error: null };
		return { member, missing: false, error: null };
	} catch (err) {
		const cached = guild.members.cache.get(userId) || null;
		if (cached) return { member: cached, missing: false, error: null };
		const missing = err?.code === 10007 || err?.status === 404;
		return {
			member: null,
			missing,
			error: missing ? null : err?.message || "Member fetch failed",
		};
	}
}

function adminText(guild, title, lines) {
	return [
		`## ${title}`,
		`**Server:** ${guild.name || guild.id}`,
		...lines,
	]
		.join("\n")
		.slice(0, 1900);
}

async function sendAdminErrors({
	prisma,
	guild,
	config,
	eventKey,
	title,
	lines,
}) {
	if (!config?.adminChannelId) return null;
	try {
		return await sendAdminAlert({
			prisma,
			guild,
			config,
			eventKey,
			text: adminText(guild, title, lines),
		});
	} catch (err) {
		log.warn(`Failed to send boost admin alert: ${err.message}`);
		return null;
	}
}

async function saveState(prisma, guildId, userId, data) {
	return prisma.memberBoostStreak.upsert({
		where: { guildId_userId: { guildId, userId } },
		create: { ...baseState(guildId, userId), ...data },
		update: data,
	});
}

function rewardEventKey(item, state, now) {
	if (item.eventType === "role_remove") {
		return `role_remove:${state.userId}:${item.ruleId}:${item.roleId}:${state.lastEventAt?.toISOString() || now.toISOString()}`;
	}
	return `${item.eventType}:${state.userId}:${item.ruleId}:${item.roleId}:${state.streakKey || state.currentPeriodStart?.toISOString() || "none"}`;
}

async function sendRewardNotifications({
	prisma,
	guild,
	member,
	config,
	templates,
	state,
	notifications,
	now,
	source,
	suppressGrants = false,
}) {
	for (const item of notifications) {
		if (
			config.notificationMode === "combined" &&
			suppressGrants &&
			(item.eventType === "role_grant" || item.eventType === "milestone")
		) {
			continue;
		}
		const role = item.role || guild.roles.cache.get(item.roleId) || null;
		const context = buildContext({
			guild,
			member,
			state,
			config,
			role,
			reason: item.reason,
			milestoneDays: item.milestoneDays,
			eventType: item.eventType,
			now,
			grantedRoles: item.eventType === "role_remove" ? [] : [item.roleMention],
			removedRoles:
				item.eventType === "role_remove" ? [item.roleMention] : [],
		});
		context.ruleId = item.ruleId;
		context.roleId = item.roleId;
		await sendNotification({
			prisma,
			guild,
			config,
			templates,
			eventType: item.eventType,
			context,
			eventKey: rewardEventKey(item, state, now),
			source,
			rewardLines: [],
		});
	}
}

async function sendRetryNotifications({
	prisma,
	guild,
	notifications,
	now = new Date(),
}) {
	if (!notifications?.length) return { errors: [] };
	const { config, templates } = await ensureGuildData(prisma, guild.id);
	const templatesByEvent = templateMap(templates);
	const errors = [];
	for (const item of notifications) {
		if (!item.userId) continue;
		const state = await prisma.memberBoostStreak.findUnique({
			where: {
				guildId_userId: { guildId: guild.id, userId: item.userId },
			},
		});
		if (!state) continue;
		const fetched = await fetchMemberSafe(guild, item.userId);
		if (!fetched.member) {
			if (fetched.error) errors.push(fetched.error);
			continue;
		}
		await sendRewardNotifications({
			prisma,
			guild,
			member: fetched.member,
			config,
			templates: templatesByEvent,
			state,
			notifications: [item],
			now,
			source: "retry",
		});
	}
	return { errors };
}

async function sendTransitionNotification({
	prisma,
	guild,
	member,
	config,
	templates,
	state,
	transition,
	rewards,
	now,
	source,
}) {
	const eventType =
		transition.eventType === "boost_resume" ? "resume" : "start";
	const context = buildContext({
		guild,
		member,
		state,
		config,
		eventType,
		now,
		grantedRoles: rewards.grantedRoles,
		removedRoles: rewards.removedRoles,
	});
	const lines =
		config.notificationMode === "combined"
			? rewardLines(
					rewards.notifications.filter(
						(item) => item.eventType !== "role_remove",
					),
				)
			: [];
	return sendNotification({
		prisma,
		guild,
		config,
		templates,
		eventType,
		context,
		eventKey: `notify:${transition.eventKey}`,
		source,
		rewardLines: lines,
	});
}

async function processMemberUpdate({
	client,
	guild,
	member,
	source = "raw",
	now = new Date(),
}) {
	const prisma = client.db?.prisma;
	if (!prisma || !guild || !member?.id) return { skipped: true };
	const { config, templates, rules } = await ensureGuildData(
		prisma,
		guild.id,
	);
	if (!config.enabled || !config.trackingEnabled) {
		return { skipped: true, reason: "disabled" };
	}
	const templatesByEvent = templateMap(templates);

	const state = await prisma.memberBoostStreak.findUnique({
		where: { guildId_userId: { guildId: guild.id, userId: member.id } },
	});
	const transition = planTransition({
		guildId: guild.id,
		userId: member.id,
		state,
		premiumSince: member.premiumSince || null,
		now,
		graceDays: config.streakGraceDays,
	});

	if (transition.action === "none" && !state) {
		return { skipped: true, reason: "not_tracked" };
	}

	let eventLog = null;
	let duplicate = false;
	if (transition.eventKey) {
		const claimed = await claimEvent(prisma, {
			guildId: guild.id,
			userId: member.id,
			eventType: transition.eventType,
			eventKey: transition.eventKey,
			source,
			data: {
				action: transition.action,
				premiumSince: member.premiumSince
					? member.premiumSince.toISOString()
					: null,
			},
		});
		eventLog = claimed.log;
		duplicate = !claimed.claimed;
	}

	let saved;
	try {
		saved = await saveState(
			prisma,
			guild.id,
			member.id,
			transition.data,
		);
	} catch (err) {
		if (eventLog) await updateEvent(prisma, eventLog.id, { error: err.message });
		throw err;
	}

	const rewards = await evaluateRewards({
		prisma,
		guild,
		member,
		config,
		rules,
		state: saved,
		now,
	});
	const expired =
		(transition.action === "expire" || transition.action === "start") &&
		config.rewardsEnabled &&
		config.milestonesEnabled
			? await removeExpiredMilestoneRoles({
					prisma,
					guild,
					member,
					now,
				})
			: { notifications: [], errors: [] };
	const allNotifications = [
		...rewards.notifications,
		...expired.notifications,
	];
	const allErrors = [...rewards.errors, ...expired.errors];

	const stateErrors = stateError(saved, allErrors);
	if (stateErrors) {
		saved = await prisma.memberBoostStreak
			.update({ where: { id: saved.id }, data: stateErrors })
			.catch(() => saved);
	}

	let notificationResult = null;
	if (
		!duplicate &&
		(transition.eventType === "boost_start" ||
			transition.eventType === "boost_resume")
	) {
		notificationResult = await sendTransitionNotification({
			prisma,
			guild,
			member,
			config,
			templates: templatesByEvent,
			state: saved,
			transition,
			rewards: {
				...rewards,
				notifications: allNotifications,
				grantedRoles: rewards.grantedRoles,
				removedRoles: expired.notifications
					.filter((item) => item.eventType === "role_remove")
					.map((item) => item.roleMention),
			},
			now,
			source,
		});
	}

	if (!duplicate && allNotifications.length) {
		await sendRewardNotifications({
			prisma,
			guild,
			member,
			config,
			templates: templatesByEvent,
			state: saved,
			notifications: allNotifications,
			now,
			source,
			suppressGrants:
				(transition.eventType === "boost_start" ||
					transition.eventType === "boost_resume") &&
				notificationResult?.sent === true,
		});
	}

	if (allErrors.length) {
		log.warn(
			`Boost reward errors for ${member.id} in ${guild.id}: ${allErrors.join("; ")}`,
		);
		await sendAdminErrors({
			prisma,
			guild,
			config,
			eventKey: `admin:reward:${guild.id}:${member.id}:${saved.streakKey || saved.lastEventAt?.toISOString() || "none"}:${allErrors.join("|").slice(0, 120)}`,
			title: "Boost Reward Errors",
			lines: [
				`**Member:** ${userMention(member.id)}`,
				...allErrors.slice(0, 10).map((error) => `- ${error}`),
			],
		});
	}

	return {
		action: transition.action,
		duplicate,
		state: saved,
		notifications: allNotifications,
		errors: allErrors,
		notificationResult,
	};
}

async function handleMemberLeave({ client, guild, userId, now = new Date() }) {
	const prisma = client.db?.prisma;
	if (!prisma || !guild || !userId) return { skipped: true };
	const config = await prisma.guildBoostConfig.findUnique({
		where: { guildId: guild.id },
	});
	if (!config || !config.enabled || !config.trackingEnabled) {
		return { skipped: true };
	}
	const state = await prisma.memberBoostStreak.findUnique({
		where: { guildId_userId: { guildId: guild.id, userId } },
	});
	if (!state) return { skipped: true };
	const transition = planTransition({
		guildId: guild.id,
		userId,
		state,
		premiumSince: null,
		now,
		graceDays: config.streakGraceDays,
	});
	if (transition.action === "none") return { skipped: true };
	await claimEvent(prisma, {
		guildId: guild.id,
		userId,
		eventType: transition.eventType,
		eventKey: transition.eventKey,
		source: "member_leave",
	});
	const saved = await saveState(prisma, guild.id, userId, transition.data);
	return { action: transition.action, state: saved };
}

async function expireWithoutMember({ prisma, guildId, state, now, graceDays = 1 }) {
	const transition = planTransition({
		guildId,
		userId: state.userId,
		state,
		premiumSince: null,
		now,
		graceDays,
	});
	if (transition.action === "none") {
		if (!state.needsReconcile && !state.lastError) return null;
		return saveState(prisma, guildId, state.userId, transition.data);
	}
	if (transition.action !== "stop" && transition.action !== "expire") {
		return null;
	}
	return saveState(prisma, guildId, state.userId, transition.data);
}

async function reconcileGuild({
	client,
	guild,
	full = false,
	now = new Date(),
	limit = 500,
}) {
	const prisma = client.db?.prisma;
	if (!prisma || !guild) return { skipped: true };
	const config = await prisma.guildBoostConfig.findUnique({
		where: { guildId: guild.id },
	});
	if (!config || !config.enabled || !config.trackingEnabled) {
		return { skipped: true };
	}
	await ensureGuildData(prisma, guild.id);

	const processed = new Set();
	const errors = [];
	let boosters = [];

	if (full) {
		const members = await guild.members.fetch().catch((err) => {
			errors.push(`member fetch: ${err.message}`);
			return null;
		});
		boosters = members
			? [...members.filter((member) => member.premiumSince).values()]
			: [
					...guild.members.cache
						.filter((member) => member.premiumSince)
						.values(),
				];
	} else {
		boosters = [
			...guild.members.cache
				.filter((member) => member.premiumSince)
				.values(),
		];
	}

	for (const member of boosters.slice(0, limit)) {
		try {
			await processMemberUpdate({
				client,
				guild,
				member,
				source: "reconcile",
				now,
			});
			processed.add(member.id);
		} catch (err) {
			errors.push(`${member.id}: ${err.message}`);
		}
		if (full) await sleep(10);
	}

	const states = await prisma.memberBoostStreak.findMany({
		where: {
			guildId: guild.id,
			OR: [
				{ isBoosting: true },
				{ graceUntil: { gt: now } },
				{ needsReconcile: true },
				{ graceUntil: { lte: now } },
				{ isBoosting: false, graceUntil: null, streak: { gt: 0 } },
				{
					isBoosting: false,
					graceUntil: null,
					currentPeriodStart: { not: null },
				},
				{
					isBoosting: false,
					graceUntil: null,
					carriedTenureSeconds: { gt: 0 },
				},
				{
					isBoosting: false,
					graceUntil: null,
					streakKey: { not: null },
				},
			],
		},
		take: limit,
		orderBy: [{ needsReconcile: "desc" }, { updatedAt: "asc" }],
	});

	for (const state of states) {
		if (processed.has(state.userId)) continue;
		const fetched = await fetchMemberSafe(guild, state.userId);
		if (!fetched.member) {
			if (!fetched.missing) {
				errors.push(
					`${state.userId}: ${fetched.error || "member fetch failed"}`,
				);
				continue;
			}
			try {
				const saved = await expireWithoutMember({
					prisma,
					guildId: guild.id,
					state,
					now,
					graceDays: config.streakGraceDays,
				});
				if (saved) processed.add(state.userId);
			} catch (err) {
				errors.push(`${state.userId}: ${err.message}`);
			}
			continue;
		}
		const member = fetched.member;
		try {
			await processMemberUpdate({
				client,
				guild,
				member,
				source: "reconcile",
				now,
			});
			processed.add(state.userId);
		} catch (err) {
			errors.push(`${state.userId}: ${err.message}`);
		}
		await sleep(10);
	}

	await prisma.guildBoostConfig
		.update({
			where: { guildId: guild.id },
			data: {
				lastReconciledAt: now,
				lastReconcileError: errors.length
					? errors.join("; ").slice(0, 1000)
					: null,
			},
		})
		.catch(() => null);

	if (errors.length) {
		await sendAdminErrors({
			prisma,
			guild,
			config,
			eventKey: `admin:reconcile:${guild.id}:${now.toISOString().slice(0, 13)}:${errors.join("|").slice(0, 120)}`,
			title: "Boost Reconciliation Errors",
			lines: errors.slice(0, 10).map((error) => `- ${error}`),
		});
	}

	return { processed: processed.size, errors };
}

async function sweepGuild({ client, guild, now = new Date() }) {
	const prisma = client.db?.prisma;
	if (!prisma || !guild) return { skipped: true };
	const result = await reconcileGuild({
		client,
		guild,
		full: false,
		now,
	});
	let retry = { retried: 0, errors: [], notifications: [] };
	try {
		retry = await retryFailures({ prisma, guild, now, limit: 50 });
		const sent = await sendRetryNotifications({
			prisma,
			guild,
			notifications: retry.notifications,
			now,
		});
		retry.errors.push(...sent.errors);
	} catch (err) {
		retry.errors.push(err.message);
	}
	if (retry.errors.length) {
		const config = await prisma.guildBoostConfig
			.findUnique({ where: { guildId: guild.id } })
			.catch(() => null);
		if (config) {
			await sendAdminErrors({
				prisma,
				guild,
				config,
				eventKey: `admin:retry:${guild.id}:${now.toISOString().slice(0, 13)}:${retry.errors.join("|").slice(0, 120)}`,
				title: "Boost Retry Errors",
				lines: retry.errors.slice(0, 10).map((error) => `- ${error}`),
			});
		}
	}
	return {
		...result,
		retry: retrySummary(retry),
	};
}

async function retryGuild({ client, guild, now = new Date() }) {
	const prisma = client.db?.prisma;
	if (!prisma || !guild) return { skipped: true };
	const retry = await retryFailures({ prisma, guild, now, limit: 100 });
	try {
		const sent = await sendRetryNotifications({
			prisma,
			guild,
			notifications: retry.notifications,
			now,
		});
		retry.errors.push(...sent.errors);
	} catch (err) {
		retry.errors.push(err.message);
	}
	if (retry.errors.length) {
		const config = await prisma.guildBoostConfig
			.findUnique({ where: { guildId: guild.id } })
			.catch(() => null);
		if (config) {
			await sendAdminErrors({
				prisma,
				guild,
				config,
				eventKey: `admin:retry:${guild.id}:${now.toISOString().slice(0, 13)}:${retry.errors.join("|").slice(0, 120)}`,
				title: "Boost Retry Errors",
				lines: retry.errors.slice(0, 10).map((error) => `- ${error}`),
			});
		}
	}
	return retrySummary(retry);
}

async function getGuildHealth(prisma, guildId) {
	const [
		config,
		tracked,
		active,
		needsReconcile,
		failedGrants,
		failedRemoves,
		pendingRemoves,
		pendingAwards,
		failedAwards,
		errors,
	] = await Promise.all([
		prisma.guildBoostConfig.findUnique({ where: { guildId } }),
		prisma.memberBoostStreak.count({ where: { guildId } }),
		prisma.memberBoostStreak.count({
			where: { guildId, isBoosting: true },
		}),
		prisma.memberBoostStreak.count({
			where: { guildId, needsReconcile: true },
		}),
		prisma.guildBoostRoleGrant.count({
			where: { guildId, status: RULE_STATUS.FAILED_GRANT },
		}),
		prisma.guildBoostRoleGrant.count({
			where: { guildId, status: RULE_STATUS.FAILED_REMOVE },
		}),
		prisma.guildBoostRoleGrant.count({
			where: { guildId, status: RULE_STATUS.PENDING_REMOVE },
		}),
		prisma.guildBoostMilestoneAward.count({
			where: { guildId, status: "pending" },
		}),
		prisma.guildBoostMilestoneAward.count({
			where: { guildId, status: "failed" },
		}),
		prisma.memberBoostStreak.findMany({
			where: { guildId, lastError: { not: null } },
			orderBy: { updatedAt: "desc" },
			take: 5,
			select: {
				userId: true,
				lastError: true,
				updatedAt: true,
				needsReconcile: true,
			},
		}),
	]);
	return {
		config,
		tracked,
		active,
		needsReconcile,
		failedGrants,
		failedRemoves,
		pendingRemoves,
		pendingAwards,
		failedAwards,
		errors,
	};
}

async function getTrackedMembers(prisma, guildId, limit = 100) {
	return prisma.memberBoostStreak.findMany({
		where: { guildId },
		orderBy: [
			{ isBoosting: "desc" },
			{ streak: "desc" },
			{ updatedAt: "desc" },
		],
		take: limit,
	});
}

async function getMemberDetails(prisma, guildId, userId) {
	const [state, grants, awards] = await Promise.all([
		prisma.memberBoostStreak.findUnique({
			where: { guildId_userId: { guildId, userId } },
		}),
		prisma.guildBoostRoleGrant.findMany({
			where: { guildId, userId },
			orderBy: { updatedAt: "desc" },
		}),
		prisma.guildBoostMilestoneAward.findMany({
			where: { guildId, userId },
			orderBy: { awardedAt: "desc" },
			take: 20,
		}),
	]);
	return { state, grants, awards };
}

async function syncMember({ client, guild, userId, now = new Date() }) {
	const fetched = await fetchMemberSafe(guild, userId);
	if (!fetched.member) {
		return {
			ok: false,
			error: fetched.missing
				? "Member not found"
				: fetched.error || "Member fetch failed",
		};
	}
	const result = await processMemberUpdate({
		client,
		guild,
		member: fetched.member,
		source: "command",
		now,
	});
	if (result.skipped) return result;
	return {
		ok: true,
		action: result.action,
		duplicate: result.duplicate,
		state: result.state,
		errors: result.errors,
		notificationResult: result.notificationResult,
		notificationsSent: result.notifications?.length || 0,
	};
}

// Clear one member's streak, then re-detect an active boost. Role grants stay.
async function resetMemberStreak({ client, guild, userId, now = new Date() }) {
	const prisma = client.db?.prisma;
	if (!prisma || !guild || !userId) {
		return { ok: false, error: "Boost tracking is unavailable" };
	}
	const existing = await prisma.memberBoostStreak.findUnique({
		where: { guildId_userId: { guildId: guild.id, userId } },
	});
	if (!existing) {
		return { ok: false, error: "This member has no boost streak state." };
	}
	// Members who left can still be reset; a failed lookup cannot.
	const fetched = await fetchMemberSafe(guild, userId);
	if (!fetched.member && !fetched.missing) {
		return { ok: false, error: fetched.error || "Member fetch failed" };
	}
	const state = await prisma.memberBoostStreak.update({
		where: { id: existing.id },
		data: {
			streak: 0,
			longestStreak: 0,
			currentPeriodStart: null,
			observedSince: null,
			lastPremiumSince: null,
			inactiveSince: null,
			graceUntil: null,
			carriedTenureSeconds: 0,
			streakKey: null,
			isBoosting: false,
			lastEventAt: now,
			lastEventType: "manual_reset",
			lastReconciledAt: now,
			lastError: null,
			needsReconcile: false,
		},
	});
	if (!fetched.member?.premiumSince) {
		return { ok: true, state, redetected: false, errors: [] };
	}
	const sync = await syncMember({ client, guild, userId, now });
	const errors = [...(sync.errors || [])];
	if (sync.ok === false) errors.push(sync.error || "Sync failed");
	return {
		ok: true,
		state: sync.state || state,
		redetected: sync.ok === true,
		errors,
	};
}

module.exports = {
	resetMemberStreak,
	processMemberUpdate,
	handleMemberLeave,
	reconcileGuild,
	sweepGuild,
	retryGuild,
	getGuildHealth,
	getTrackedMembers,
	getMemberDetails,
	syncMember,
};






