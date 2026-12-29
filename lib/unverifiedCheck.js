// Required verification: after a new member's grace period, warn or kick them
// if they still have not verified. Checks ride the durable AltJob queue and are
// only scheduled for members who join while the feature is on, so enabling it
// never sweeps through existing members.
const altGuard = require("./altGuard");
const jobs = require("./alt/jobs");
const { buildVerifyUrl } = require("./verifyToken");
const { getLogger } = require("./logger");

const log = getLogger("UnverifiedCheck");
const JOB_TYPE = "unverified_check";
const DAY_MS = 24 * 60 * 60 * 1000;

function isActive(cfg) {
	return Boolean(
		cfg?.enabled &&
			cfg.verificationEnabled &&
			cfg.verificationRequired &&
			["warn", "kick"].includes(cfg.unverifiedAction),
	);
}

function dueAt(cfg, joinedAt) {
	const days = Math.max(0, Number(cfg?.unverifiedGraceDays) || 0);
	return new Date(joinedAt + days * DAY_MS);
}

async function schedule(prisma, cfg, { guildId, userId, joinedAt = Date.now() }) {
	if (!isActive(cfg)) return null;
	const runAt = dueAt(cfg, joinedAt);
	return jobs.enqueue(prisma, {
		type: JOB_TYPE,
		dedupeKey: `unverified:${guildId}:${userId}:${joinedAt}:${runAt.getTime()}`,
		guildId,
		payload: { guildId, userId, joinedAt },
		runAt,
	});
}

function skip(reason) {
	return { skipped: true, reason };
}

async function logToMods(guild, cfg, content) {
	if (!cfg.modLogChannelId) return;
	const channel =
		guild.channels.cache.get(cfg.modLogChannelId) ||
		(await guild.channels.fetch(cfg.modLogChannelId).catch(() => null));
	if (channel?.send) {
		await channel
			.send({ content, allowedMentions: { parse: [] } })
			.catch(() => {});
	}
}

async function runCheck(client, payload, now = Date.now()) {
	const prisma = client.db.prisma;
	const { guildId, userId, joinedAt } = payload || {};
	if (!guildId || !userId || !joinedAt) return skip("invalid_payload");

	const cfg = await altGuard.getConfig(prisma, guildId, { fresh: true });
	if (!isActive(cfg)) return skip("disabled");

	// Honor a grace period that was lengthened after the member joined.
	if (dueAt(cfg, joinedAt).getTime() > now) {
		await schedule(prisma, cfg, { guildId, userId, joinedAt });
		return skip("rescheduled");
	}

	const guild =
		client.guilds.cache.get(guildId) ||
		(await client.guilds.fetch(guildId).catch(() => null));
	if (!guild) throw new Error("guild unavailable");

	let member;
	try {
		member = await guild.members.fetch(userId);
	} catch (err) {
		if (err?.code === 10007 || err?.status === 404) return skip("member_left");
		throw err;
	}
	if (!member) return skip("member_left");
	if (member.user?.bot) return skip("bot");
	// A later rejoin gets its own check.
	if (member.joinedTimestamp && member.joinedTimestamp > joinedAt + 60 * 1000) {
		return skip("rejoined");
	}
	if (altGuard.isPrivilegedMember(member, guild)) return skip("privileged");
	const roleIds = [...member.roles.cache.keys()];
	if (altGuard.isExempt(cfg, userId, roleIds)) return skip("exempt");
	if (cfg.verifyRoleId && roleIds.includes(cfg.verifyRoleId)) {
		return skip("verified");
	}

	const record = await prisma.memberVerification.findUnique({
		where: { guildId_userId: { guildId, userId } },
	});
	// A missing record means the data was purged; do not guess.
	if (!record) return skip("no_record");
	if (record.status === "verified" || record.verifiedAt) return skip("verified");

	// Retried jobs must not repeat an action that already ran.
	const done = await prisma.verificationLog.findFirst({
		where: {
			guildId,
			userId,
			type: "action",
			classification: "unverified",
			createdAt: { gte: new Date(joinedAt) },
		},
	});
	if (done) return skip("already_done");

	const action = cfg.unverifiedAction;
	const link = buildVerifyUrl(
		guildId,
		userId,
		(cfg.verifyLinkTtlMinutes || 30) * 60 * 1000,
	);
	const name = guild.name || "this server";
	let delivered = true;
	if (action === "warn") {
		await member
			.send({
				content: `You still need to verify in **${name}** to keep access.${link ? `\n\n${link}` : ""}`,
			})
			.catch((err) => {
				delivered = false;
				log.warn?.(`warn DM failed for ${userId}: ${err.message}`);
			});
	} else {
		if (member.kickable === false) {
			await logToMods(
				guild,
				cfg,
				`Could not kick unverified member <@${userId}> (missing permission or role hierarchy).`,
			);
			return skip("not_kickable");
		}
		await member
			.send({
				content: `You were removed from **${name}** because you did not verify in time. You can rejoin and verify.`,
			})
			.catch(() => {});
		await member.kick("Alt-guard: did not verify within the grace period");
	}

	await prisma.verificationLog
		.create({
			data: {
				guildId,
				userId,
				type: "action",
				classification: "unverified",
				actionTaken: action,
			},
		})
		.catch((err) => log.warn?.(`log write failed for ${userId}: ${err.message}`));
	await logToMods(
		guild,
		cfg,
		action === "kick"
			? `Unverified member <@${userId}> was kicked after the grace period.`
			: delivered
				? `Unverified member <@${userId}> was warned after the grace period.`
				: `Unverified member <@${userId}> is past the grace period, but their DMs are closed.`,
	);
	return { applied: action };
}

module.exports = { JOB_TYPE, isActive, dueAt, schedule, runCheck };
