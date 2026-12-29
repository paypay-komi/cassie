// Join-time automod checks: account age, missing/default avatar, and the
// delayed "no message after joining" queue. Join filters stop at the first
// matching trigger; the no-message check runs independently.
const { Events, TimestampStyles, time } = require("discord.js");
const automation = require("../lib/automation");
const automod = require("../lib/automod");
const automodJoin = require("../lib/automodJoin");
const { sendAutomodLog } = require("../lib/automodLog");
const { getLogger } = require("../lib/logger");

const log = getLogger("AutomodJoin");
const DAY_MS = 24 * 60 * 60 * 1000;

function accountAgeTrigger(member, filter) {
	const minimum = automod.clampInt(filter.threshold, 7, 1, 3650);
	if (!automod.testAccountAge(member.user, { threshold: minimum })) return null;
	const createdAt = new Date(member.user.createdAt);
	const ageDays = Math.floor((Date.now() - createdAt.getTime()) / DAY_MS);
	return {
		type: "accountage",
		filter,
		reason: `Automod: account age (${ageDays}d old, minimum ${minimum}d)`,
		content:
			`Account created ${time(createdAt, TimestampStyles.RelativeTime)} ` +
			`(${ageDays} days old, minimum ${minimum}).`,
	};
}

function noAvatarTrigger(member, filter) {
	if (!automod.testNoAvatar(member.user, filter)) return null;
	return {
		type: "noavatar",
		filter,
		reason: "Automod: no profile picture",
		content: "No custom profile picture (Discord default avatar).",
	};
}

module.exports = {
	name: Events.GuildMemberAdd,
	description: "Runs join-time automod filters such as account age and avatars",

	async execute(client, member) {
		if (!member?.guild) return;
		if (!member.user || member.user.bot) return;

		const guild = member.guild;
		const prisma = client.db?.prisma;
		const cfg = await automation.getAutomodConfig(prisma, guild.id);
		if (!cfg?.enabled) return;

		if (automation.isAutomodIgnoredMember(member, guild)) return;
		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (automation.isAutomodExempt(cfg, member.id, null, roleIds)) return;

		const joinedAt = member.joinedTimestamp
			? new Date(member.joinedTimestamp)
			: new Date();
		const noMessageFilter = automation.getFilter(cfg, "nojoinmessage");
		if (noMessageFilter?.enabled) {
			await automodJoin.queueNoMessageCheck(prisma, {
				guildId: guild.id,
				userId: member.id,
				joinedAt,
				filter: noMessageFilter,
			});
		}

		const overridden = (type) => automod.resolveRoleOverride(cfg.roleOverrides || [], type, roleIds).skip;
		const ageFilter = automation.getFilter(cfg, "accountage");
		let trigger = ageFilter?.enabled && !overridden("accountage")
			? accountAgeTrigger(member, ageFilter)
			: null;
		if (!trigger) {
			const avatarFilter = automation.getFilter(cfg, "noavatar");
			if (avatarFilter?.enabled && !overridden("noavatar")) {
				trigger = noAvatarTrigger(member, avatarFilter);
			}
		}
		if (!trigger) return;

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
			trigger.type,
			{
				escalation: strikeInfo?.escalation,
				reason: trigger.reason,
			},
		);

		await sendAutomodLog(
			guild,
			cfg,
			{
				author: { tag: member.user.tag, id: member.id },
				channelId: null,
				content: trigger.content,
			},
			{ type: trigger.type, filter: trigger.filter },
			result,
			strikeInfo,
		);

		if (result.actions.includes("kick") || result.actions.includes("ban")) {
			await automodJoin.cancelCheck(prisma, guild.id, member.id);
		}

		log.info(
			`Automod ${trigger.type} in ${guild.name}: ${member.user.tag} -> ` +
				`${result.actions.join(", ") || "no action"}`,
		);
	},
};
