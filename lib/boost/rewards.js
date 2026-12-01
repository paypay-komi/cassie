const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { RULE_TYPES, RULE_STATUS } = require("./constants");
const { tenureDays } = require("./time");
const { logEvent } = require("./audit");




function roleIssue(guild, role, botMember) {
	if (!role) return "Role no longer exists";
	if (role.id === guild.id) return "The @everyone role cannot be managed";
	if (role.managed) return "Role is managed by Discord or an integration";
	if (!botMember) return "Bot member is not available";
	if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
		return "Bot is missing Manage Roles";
	}
	if (role.position >= botMember.roles.highest.position) {
		return "Role is higher than or equal to the bot's highest role";
	}
	return null;
}

async function getRole(guild, roleId) {
	const cached = guild.roles.cache.get(roleId);
	if (cached) return cached;
	return guild.roles.fetch(roleId).catch(() => null);
}

async function getBotMember(guild) {
	if (guild.members.me) return guild.members.me;
	return guild.members.fetchMe().catch(() => null);
}

function notification(eventType, rule, role, reason, extra = {}) {
	return {
		eventType,
		ruleId: rule?.id,
		ruleType: rule?.type,
		roleId: role?.id || rule?.roleId,
		roleName: role?.name || "",
		roleMention: role ? `${roleMention(role.id)}` : "",
		role: role || null,
		reason,
		...extra,
	};
}

async function upsertGrantFailure(prisma, grant, guildId, userId, rule, now, error) {
	const data = {
		guildId,
		userId,
		ruleId: rule.id,
		roleId: rule.roleId,
		status: RULE_STATUS.FAILED_GRANT,
		lastAttemptAt: now,
		attempts: { increment: 1 },
		lastError: error,
	};
	const result = await prisma.guildBoostRoleGrant.upsert({
		where: {
			guildId_userId_roleId_ruleId: {
				guildId,
				userId,
				roleId: rule.roleId,
				ruleId: rule.id,
			},
		},
		create: { ...data, attempts: 1 },
		update: data,
	});
	await logEvent(prisma, {
		guildId,
		userId,
		eventType: "role_grant",
		eventKey: `role_grant:${result.id}:${result.attempts}`,
		source: "rewards",
		data: { ruleId: rule.id, roleId: rule.roleId },
		error,
	});
	return result;
}

async function grantRuleRole({
	prisma,
	guild,
	member,
	rule,
	now,
	notify = true,
	reason,
	source = "rewards",
}) {
	const userId = member.id;
	const grant = await prisma.guildBoostRoleGrant.findUnique({
		where: {
			guildId_userId_roleId_ruleId: {
				guildId: guild.id,
				userId,
				roleId: rule.roleId,
				ruleId: rule.id,
			},
		},
	});

	const role = await getRole(guild, rule.roleId);
	const hasRole = member.roles.cache.has(rule.roleId);
	const other = await prisma.guildBoostRoleGrant.findFirst({
		where: {
			guildId: guild.id,
			userId,
			roleId: rule.roleId,
			ruleId: { not: rule.id },
			status: { in: [RULE_STATUS.ACTIVE, RULE_STATUS.PREEXISTING] },
		},
	});

	if (hasRole) {
		const preexisting = !other;
		if (!grant) {
			const created = await prisma.guildBoostRoleGrant.create({
				data: {
					guildId: guild.id,
					userId,
					ruleId: rule.id,
					roleId: rule.roleId,
					status: preexisting
						? RULE_STATUS.PREEXISTING
						: RULE_STATUS.ACTIVE,
					preexisting,
					grantedAt: now,
					lastAttemptAt: now,
					attempts: 1,
				},
			});
			return {
				ok: true,
				granted: false,
				preexisting,
				role,
				grant: created,
				notification: null,
			};
		}
		if (grant.status !== RULE_STATUS.ACTIVE) {
			await prisma.guildBoostRoleGrant.update({
				where: { id: grant.id },
				data: {
					status: preexisting
						? RULE_STATUS.PREEXISTING
						: RULE_STATUS.ACTIVE,
					preexisting,
					removedAt: null,
					lastAttemptAt: now,
					lastError: null,
				},
			});
		}
		return {
			ok: true,
			granted: false,
			preexisting: grant.preexisting && preexisting,
			role,
			grant,
			notification: null,
		};
	}

	const issue = roleIssue(guild, role, await getBotMember(guild));
	if (issue) {
		const failed = await upsertGrantFailure(
			prisma,
			grant,
			guild.id,
			userId,
			rule,
			now,
			issue,
		);
		return {
			ok: false,
			granted: false,
			error: issue,
			role,
			grant: failed,
			notification: null,
		};
	}

	try {
		await member.roles.add(rule.roleId, reason || "Boost reward");
		const updated = await prisma.guildBoostRoleGrant.upsert({
			where: {
				guildId_userId_roleId_ruleId: {
					guildId: guild.id,
					userId,
					roleId: rule.roleId,
					ruleId: rule.id,
				},
			},
			create: {
				guildId: guild.id,
				userId,
				ruleId: rule.id,
				roleId: rule.roleId,
				status: RULE_STATUS.ACTIVE,
				preexisting: false,
				grantedAt: now,
				lastAttemptAt: now,
				attempts: 1,
				lastError: null,
			},
			update: {
				status: RULE_STATUS.ACTIVE,
				preexisting: false,
				grantedAt: now,
				removedAt: null,
				lastAttemptAt: now,
				attempts: { increment: 1 },
				lastError: null,
			},
		});
		await logEvent(prisma, {
			guildId: guild.id,
			userId,
			eventType: "role_grant",
			eventKey: `role_grant:${updated.id}:${updated.attempts}`,
			source,
			data: { ruleId: rule.id, roleId: rule.roleId },
		});
		return {
			ok: true,
			granted: true,
			preexisting: false,
			role,
			grant: updated,
			notification: notify
				? notification(
						"role_grant",
						rule,
						role,
						reason || "Boost reward",
						{ userId },
					)
				: null,
		};
	} catch (err) {
		const failed = await upsertGrantFailure(
			prisma,
			grant,
			guild.id,
			userId,
			rule,
			now,
			err.message,
		);
		return {
			ok: false,
			granted: false,
			error: err.message,
			role,
			grant: failed,
			notification: null,
		};
	}
}

async function upsertRemoveFailure(prisma, grant, now, error) {
	const result = await prisma.guildBoostRoleGrant.update({
		where: { id: grant.id },
		data: {
			status: RULE_STATUS.FAILED_REMOVE,
			lastAttemptAt: now,
			attempts: { increment: 1 },
			lastError: error,
		},
	});
	await logEvent(prisma, {
		guildId: grant.guildId,
		userId: grant.userId,
		eventType: "role_remove",
		eventKey: `role_remove:${grant.id}:${result.attempts}`,
		source: "rewards",
		data: { ruleId: grant.ruleId, roleId: grant.roleId },
		error,
	});
	return result;
}

async function removeRuleRole({
	prisma,
	guild,
	member,
	rule,
	grant: existingGrant,
	now,
	notify = true,
	reason,
	source = "rewards",
}) {
	const grant =
		existingGrant ||
		(await prisma.guildBoostRoleGrant.findUnique({
			where: {
				guildId_userId_roleId_ruleId: {
					guildId: guild.id,
					userId: member.id,
					roleId: rule.roleId,
					ruleId: rule.id,
				},
			},
		}));
	if (!grant) {
		return {
			ok: true,
			removed: false,
			role: await getRole(guild, rule.roleId),
			notification: null,
		};
	}

	if (grant.preexisting) {
		await prisma.guildBoostRoleGrant.update({
			where: { id: grant.id },
			data: { status: RULE_STATUS.PREEXISTING, lastError: null },
		});
		return {
			ok: true,
			removed: false,
			role: await getRole(guild, rule.roleId),
			notification: null,
		};
	}

	const role = await getRole(guild, rule.roleId);
	if (!member.roles.cache.has(rule.roleId)) {
		await prisma.guildBoostRoleGrant.update({
			where: { id: grant.id },
			data: {
				status: RULE_STATUS.REMOVED,
				removedAt: now,
				lastAttemptAt: now,
				lastError: null,
			},
		});
		return {
			ok: true,
			removed: false,
			role,
			notification: null,
		};
	}

	const other = await prisma.guildBoostRoleGrant.findFirst({
		where: {
			guildId: guild.id,
			userId: member.id,
			roleId: rule.roleId,
			id: { not: grant.id },
			status: { in: [RULE_STATUS.ACTIVE, RULE_STATUS.PREEXISTING] },
		},
	});
	if (other) {
		await prisma.guildBoostRoleGrant.update({
			where: { id: grant.id },
			data: { status: RULE_STATUS.REMOVED, removedAt: now },
		});
		return {
			ok: true,
			removed: false,
			role,
			notification: null,
		};
	}

	const issue = roleIssue(guild, role, await getBotMember(guild));
	if (issue) {
		const failed = await upsertRemoveFailure(
			prisma,
			grant,
			now,
			issue,
		);
		return {
			ok: false,
			removed: false,
			error: issue,
			role,
			grant: failed,
			notification: null,
		};
	}

	try {
		await member.roles.remove(rule.roleId, reason || "Boost reward ended");
		const updated = await prisma.guildBoostRoleGrant.update({
			where: { id: grant.id },
			data: {
				status: RULE_STATUS.REMOVED,
				removedAt: now,
				lastAttemptAt: now,
				attempts: { increment: 1 },
				lastError: null,
			},
		});
		await logEvent(prisma, {
			guildId: guild.id,
			userId: member.id,
			eventType: "role_remove",
			eventKey: `role_remove:${updated.id}:${updated.attempts}`,
			source,
			data: { ruleId: rule.id, roleId: rule.roleId },
		});
		return {
			ok: true,
			removed: true,
			role,
			grant: updated,
			notification: notify
				? notification(
						"role_remove",
						rule,
						role,
						reason || "Boost reward ended",
						{ userId: member.id },
					)
				: null,
		};
	} catch (err) {
		const failed = await upsertRemoveFailure(
			prisma,
			grant,
			now,
			err.message,
		);
		return {
			ok: false,
			removed: false,
			error: err.message,
			role,
			grant: failed,
			notification: null,
		};
	}
}

async function removeLowerMilestoneRoles({
	prisma,
	guild,
	member,
	currentRule,
	now,
	notifications,
}) {
	const grants = await prisma.guildBoostRoleGrant.findMany({
		where: {
			guildId: guild.id,
			userId: member.id,
			status: RULE_STATUS.ACTIVE,
			ruleId: { not: currentRule.id },
			rule: {
				type: RULE_TYPES.MILESTONE,
				thresholdDays: { lt: currentRule.thresholdDays },
				enabled: true,
			},
		},
		include: { rule: true },
	});
	const errors = [];
	for (const grant of grants) {
		const result = await removeRuleRole({
			prisma,
			guild,
			member,
			rule: grant.rule,
			grant,
			now,
			notify: grant.rule.notifyRemove,
			reason: "Replaced by a higher boost milestone",
			source: "rewards",
		});
		if (result.notification) notifications.push(result.notification);
		if (!result.ok) errors.push(result.error);
	}
	return { notifications, errors };
}

async function evaluateRewards({
	prisma,
	guild,
	member,
	config,
	rules,
	state,
	now = new Date(),
}) {
	const notifications = [];
	const errors = [];
	if (!config.rewardsEnabled || !config.trackingEnabled) {
		return { notifications, errors, grantedRoles: [], removedRoles: [] };
	}

	const activeRules = rules
		.filter((rule) => rule.type === RULE_TYPES.ACTIVE && rule.enabled)
		.sort((a, b) => b.priority - a.priority);
	for (const rule of activeRules) {
		if (state.isBoosting) {
			const result = await grantRuleRole({
				prisma,
				guild,
				member,
				rule,
				now,
				notify: rule.notifyGrant,
				reason: rule.label || "Active booster reward",
			});
			if (result.notification) notifications.push(result.notification);
			if (!result.ok) errors.push(result.error);
		} else if (rule.retentionPolicy === "remove") {
			const result = await removeRuleRole({
				prisma,
				guild,
				member,
				rule,
				now,
				notify: rule.notifyRemove,
				reason: rule.label || "No longer boosting",
			});
			if (result.notification) notifications.push(result.notification);
			if (!result.ok) errors.push(result.error);
		}
	}

	if (state.isBoosting && config.milestonesEnabled && state.streakKey) {
		const days = tenureDays(state, now);
		const milestoneRules = rules
			.filter(
				(rule) =>
					rule.type === RULE_TYPES.MILESTONE &&
					rule.enabled &&
					rule.thresholdDays <= days,
			)
			.sort(
				(a, b) =>
					a.thresholdDays - b.thresholdDays ||
					b.priority - a.priority,
			);

		for (const rule of milestoneRules) {
			let award = await prisma.guildBoostMilestoneAward.findUnique({
				where: {
					guildId_userId_ruleId_streakKey: {
						guildId: guild.id,
						userId: member.id,
						ruleId: rule.id,
						streakKey: state.streakKey,
					},
				},
			});
			if (award?.status === "granted") continue;
			if (!rule.reEarn && !award) {
				const previous = await prisma.guildBoostMilestoneAward.findFirst({
					where: {
						guildId: guild.id,
						userId: member.id,
						ruleId: rule.id,
					},
				});
				if (previous) continue;
			}
			if (!award) {
				try {
					award = await prisma.guildBoostMilestoneAward.create({
						data: {
							guildId: guild.id,
							userId: member.id,
							ruleId: rule.id,
							streakKey: state.streakKey,
							thresholdDays: rule.thresholdDays,
							roleId: rule.roleId,
							status: "pending",
							lastAttemptAt: now,
							attempts: 1,
						},
					});
				} catch (err) {
					if (err?.code !== "P2002") throw err;
					award = await prisma.guildBoostMilestoneAward.findUnique({
						where: {
							guildId_userId_ruleId_streakKey: {
								guildId: guild.id,
								userId: member.id,
								ruleId: rule.id,
								streakKey: state.streakKey,
							},
						},
					});
				}
			}
			if (!award) continue;

			const result = await grantRuleRole({
				prisma,
				guild,
				member,
				rule,
				now,
				notify: false,
				reason: `${rule.thresholdDays}-day boost milestone`,
			});
			if (result.ok) {
				await prisma.guildBoostMilestoneAward.update({
					where: { id: award.id },
					data: {
						status: "granted",
						awardedAt: now,
						lastAttemptAt: now,
						attempts: { increment: 1 },
						lastError: null,
					},
				});
				if (rule.stackPolicy === "replace") {
					const lower = await removeLowerMilestoneRoles({
						prisma,
						guild,
						member,
						currentRule: rule,
						now,
						notifications,
					});
					errors.push(...lower.errors);
				}
				if (rule.notifyGrant) {
					notifications.push(
						notification(
							"milestone",
							rule,
							result.role,
							`${rule.thresholdDays}-day boost milestone`,
							{
								milestoneDays: rule.thresholdDays,
								userId: member.id,
							},
						),
					);
				}
			} else {
				await prisma.guildBoostMilestoneAward.update({
					where: { id: award.id },
					data: {
						status: "failed",
						lastAttemptAt: now,
						attempts: { increment: 1 },
						lastError: result.error,
					},
				});
				errors.push(result.error);
			}
		}
	}

	return {
		notifications,
		errors,
		grantedRoles: notifications
			.filter(
				(item) =>
					item.eventType === "role_grant" ||
					item.eventType === "milestone",
			)
			.map((item) => item.roleMention)
			.filter(Boolean),
		removedRoles: notifications
			.filter((item) => item.eventType === "role_remove")
			.map((item) => item.roleMention)
			.filter(Boolean),
	};
}

async function removeExpiredMilestoneRoles({
	prisma,
	guild,
	member,
	now = new Date(),
}) {
	const grants = await prisma.guildBoostRoleGrant.findMany({
		where: {
			guildId: guild.id,
			userId: member.id,
			status: RULE_STATUS.ACTIVE,
			rule: {
				type: RULE_TYPES.MILESTONE,
				retentionPolicy: "remove",
				enabled: true,
			},
		},
		include: { rule: true },
	});
	const notifications = [];
	const errors = [];
	for (const grant of grants) {
		const result = await removeRuleRole({
			prisma,
			guild,
			member,
			rule: grant.rule,
			grant,
			now,
			notify: grant.rule.notifyRemove,
			reason: "Boost streak ended",
		});
		if (result.notification) notifications.push(result.notification);
		if (!result.ok) errors.push(result.error);
	}
	return { notifications, errors };
}

async function retryFailures({ prisma, guild, limit = 50, now = new Date() }) {
	const config = await prisma.guildBoostConfig.findUnique({
		where: { guildId: guild.id },
	});
	if (
		!config ||
		!config.enabled ||
		!config.trackingEnabled ||
		!config.rewardsEnabled
	) {
		return { errors: [], retried: 0, notifications: [] };
	}
	const grants = await prisma.guildBoostRoleGrant.findMany({
		where: {
			guildId: guild.id,
			status: {
				in: [
					RULE_STATUS.FAILED_GRANT,
					RULE_STATUS.FAILED_REMOVE,
					RULE_STATUS.PENDING_REMOVE,
				],
			},
		},
		include: { rule: true },
		take: limit,
	});
	const errors = [];
	const notifications = [];
	let retried = 0;
	for (const grant of grants) {
		const member = await guild.members
			.fetch(grant.userId)
			.catch(() => guild.members.cache.get(grant.userId) || null);
		if (!member) continue;
		if (grant.status === RULE_STATUS.FAILED_GRANT && grant.rule.enabled) {
			const state = await prisma.memberBoostStreak.findUnique({
				where: {
					guildId_userId: {
						guildId: guild.id,
						userId: grant.userId,
					},
				},
			});
			if (!state?.isBoosting) continue;
			if (
				grant.rule.type === RULE_TYPES.MILESTONE &&
				!config.milestonesEnabled
			) {
				continue;
			}
			if (
				grant.rule.type === RULE_TYPES.MILESTONE &&
				tenureDays(state, now) < grant.rule.thresholdDays
			) {
				continue;
			}
			const result = await grantRuleRole({
				prisma,
				guild,
				member,
				rule: grant.rule,
				now,
				notify:
					grant.rule.type === RULE_TYPES.MILESTONE
						? false
						: grant.rule.notifyGrant,
				reason: grant.rule.label || "Boost reward retry",
				source: "retry",
			});
			retried++;
			if (!result.ok) errors.push(result.error);
			else if (result.notification) {
				notifications.push(result.notification);
			}
		} else if (
			grant.rule.enabled &&
			grant.rule.retentionPolicy === "remove"
		) {
			const result = await removeRuleRole({
				prisma,
				guild,
				member,
				rule: grant.rule,
				grant,
				now,
				notify: grant.rule.notifyRemove,
				reason: "Boost reward cleanup retry",
				source: "retry",
			});
			retried++;
			if (!result.ok) errors.push(result.error);
			else if (result.notification) {
				notifications.push(result.notification);
			}
		}
	}
	return { errors, retried, notifications };
}

module.exports = {
	evaluateRewards,
	removeExpiredMilestoneRoles,
	retryFailures,
	grantRuleRole,
	removeRuleRole,
	roleIssue,
};



