// Durable join-time automod helpers: no-avatar checks and delayed "no message
// after joining" checks. Queue rows survive restarts and are cancelled by a
// member message or by leaving the guild.
const { getLogger } = require("./logger");
const { formatDurationShort } = require("./duration");
const automation = require("./automation");
const automod = require("./automod");
const { sendAutomodLog } = require("./automodLog");

const log = getLogger("AutomodJoin");
const STALE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

async function queueNoMessageCheck(
	prisma,
	{ guildId, userId, joinedAt, filter },
) {
	if (!prisma?.automodJoinCheck || !guildId || !userId) return null;
	const joined = joinedAt ? new Date(joinedAt) : new Date();
	if (!Number.isFinite(joined.getTime())) return null;

	const activity = await prisma.guildMemberActivity
		.findUnique({
			where: { guildId_userId: { guildId, userId } },
			select: { lastMessageAt: true },
		})
		.catch(() => null);
	if (
		activity?.lastMessageAt &&
		new Date(activity.lastMessageAt).getTime() >= joined.getTime()
	) {
		return null;
	}

	const dueAt = new Date(
		joined.getTime() + automod.getJoinGraceSeconds(filter) * 1000,
	);
	try {
		return await prisma.automodJoinCheck.upsert({
			where: { guildId_userId: { guildId, userId } },
			create: { guildId, userId, joinedAt: joined, dueAt },
			update: {
				joinedAt: joined,
				dueAt,
				messageAt: null,
				status: "pending",
				attempts: 0,
				lastError: null,
			},
		});
	} catch (err) {
		log.warn(`Could not queue join check for ${guildId}/${userId}: ${err.message}`);
		return null;
	}
}

async function cancelCheck(prisma, guildId, userId) {
	if (!prisma?.automodJoinCheck) return null;
	return prisma.automodJoinCheck
		.updateMany({
			where: { guildId, userId, status: { in: ["pending", "running"] } },
			data: { status: "done" },
		})
		.catch(() => null);
}

async function markMessage(prisma, guildId, userId, at = new Date()) {
	if (!prisma?.automodJoinCheck) return null;
	return prisma.automodJoinCheck
		.updateMany({
			where: { guildId, userId, status: { in: ["pending", "running"] } },
			data: { status: "done", messageAt: at },
		})
		.catch(() => null);
}

async function claimDue(prisma, limit = 10) {
	if (!prisma?.automodJoinCheck) return [];
	const now = new Date();
	const rows = await prisma.automodJoinCheck.findMany({
		where: { status: "pending", dueAt: { lte: now } },
		orderBy: { dueAt: "asc" },
		take: limit,
	});
	const claimed = [];
	for (const row of rows) {
		const result = await prisma.automodJoinCheck.updateMany({
			where: { id: row.id, status: "pending" },
			data: { status: "running", attempts: { increment: 1 } },
		});
		if (result.count) {
			claimed.push({
				...row,
				status: "running",
				attempts: row.attempts + 1,
			});
		}
	}
	return claimed;
}

async function requeue(prisma, id) {
	if (!prisma?.automodJoinCheck) return null;
	return prisma.automodJoinCheck
		.update({
			where: { id },
			data: { status: "pending" },
		})
		.catch(() => null);
}

async function complete(prisma, id, status = "done") {
	if (!prisma?.automodJoinCheck) return null;
	return prisma.automodJoinCheck
		.update({
			where: { id },
			data: { status, lastError: null },
		})
		.catch(() => null);
}

async function fail(prisma, job, err) {
	if (!prisma?.automodJoinCheck) return null;
	const message = String(err?.message || err || "unknown error").slice(0, 500);
	const attempts = Number(job?.attempts) || 1;
	if (attempts >= MAX_ATTEMPTS) {
		log.warn(`Join check ${job?.id} failed permanently: ${message}`);
		return prisma.automodJoinCheck
			.update({
				where: { id: job.id },
				data: { status: "failed", lastError: message },
			})
			.catch(() => null);
	}
	const delay = Math.min(60 * 60 * 1000, 60 * 1000 * 2 ** attempts);
	return prisma.automodJoinCheck
		.update({
			where: { id: job.id },
			data: {
				status: "pending",
				lastError: message,
				dueAt: new Date(Date.now() + delay),
			},
		})
		.catch(() => null);
}

async function reapStale(prisma, olderThanMs = STALE_MS) {
	if (!prisma?.automodJoinCheck) return { count: 0 };
	return prisma.automodJoinCheck
		.updateMany({
			where: {
				status: "running",
				updatedAt: { lt: new Date(Date.now() - olderThanMs) },
			},
			data: { status: "pending" },
		})
		.catch(() => ({ count: 0 }));
}

async function runCheck(client, job) {
	const prisma = client?.db?.prisma;
	if (!prisma?.automodJoinCheck) return { skipped: true };

	const current = await prisma.automodJoinCheck.findUnique({
		where: { id: job.id },
	});
	if (!current || current.status === "done" || current.status === "failed") {
		return { skipped: true };
	}
	if (current.messageAt) return { skipped: true, reason: "message" };
	if (current.dueAt.getTime() > Date.now()) {
		return { skipped: true, reason: "not_due" };
	}

	const guild =
		client.guilds.cache.get(job.guildId) ||
		(await client.guilds.fetch(job.guildId).catch(() => null));
	if (!guild) return { skipped: true, reason: "guild_unavailable" };

	const member = await guild.members.fetch(job.userId).catch(() => null);
	if (!member) return { skipped: true, reason: "member_left" };

	const cfg = await automation.getAutomodConfig(prisma, guild.id);
	if (!cfg?.enabled) return { skipped: true, reason: "automod_disabled" };

	const filter = automation.getFilter(cfg, "nojoinmessage");
	if (!filter?.enabled) return { skipped: true, reason: "filter_disabled" };

	if (automation.isAutomodIgnoredMember(member, guild)) {
		return { skipped: true, reason: "ignored" };
	}
	const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
	if (automation.isAutomodExempt(cfg, member.id, null, roleIds)) {
		return { skipped: true, reason: "exempt" };
	}
	if (automod.resolveRoleOverride(cfg.roleOverrides || [], "nojoinmessage", roleIds).skip) {
		return { skipped: true, reason: "role_override" };
	}

	const activity = await prisma.guildMemberActivity
		.findUnique({
			where: { guildId_userId: { guildId: guild.id, userId: member.id } },
			select: { lastMessageAt: true },
		})
		.catch(() => null);
	if (
		activity?.lastMessageAt &&
		new Date(activity.lastMessageAt).getTime() >=
			new Date(current.joinedAt).getTime()
	) {
		return { skipped: true, reason: "message" };
	}

	const grace = Math.max(
		60,
		Math.round(
			(new Date(current.dueAt).getTime() -
				new Date(current.joinedAt).getTime()) /
				1000,
		),
	);
	const strikeInfo = await automation.recordAutomodStrike(
		prisma,
		cfg,
		guild.id,
		member.id,
	);
	const result = await automation.applyAutomodPunishments(
		client,
		guild,
		member,
		cfg,
		"nojoinmessage",
		{
			escalation: strikeInfo?.escalation,
			reason: `Automod: no message within ${formatDurationShort(grace)} after joining`,
		},
	);

	await sendAutomodLog(
		guild,
		cfg,
		{
			author: { tag: member.user.tag, id: member.id },
			channelId: null,
			content: `No message within ${formatDurationShort(grace)} after joining.`,
		},
		{ type: "nojoinmessage", filter },
		result,
		strikeInfo,
	);

	log.info(
		`Automod nojoinmessage in ${guild.name}: ${member.user.tag} -> ` +
			`${result.actions.join(", ") || "no action"}`,
	);
	return { ok: true, actions: result.actions, type: "nojoinmessage" };
}

module.exports = {
	queueNoMessageCheck,
	cancelCheck,
	markMessage,
	claimDue,
	requeue,
	complete,
	fail,
	reapStale,
	runCheck,
};
