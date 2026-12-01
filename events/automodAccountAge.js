// AI-assisted: join-time automod check that removes accounts younger than the
// configured minimum age. The threshold lives on the `accountage` filter.
const { Events, TimestampStyles, time } = require("discord.js");
const automation = require("../lib/automation");
const automod = require("../lib/automod");
const { sendAutomodLog } = require("../lib/automodLog");
const { getLogger } = require("../lib/logger");

const log = getLogger("AutomodJoin");
const DAY_MS = 24 * 60 * 60 * 1000;

module.exports = {
	name: Events.GuildMemberAdd,
	description: "Runs join-time automod filters such as account age",

	async execute(client, member) {
		if (!member?.guild) return;
		if (!member.user || member.user.bot) return;

		const guild = member.guild;
		const cfg = await automation.getAutomodConfig(
			client.db.prisma,
			guild.id,
		);
		if (!cfg?.enabled) return;

		const filter = automation.getFilter(cfg, "accountage");
		if (!filter?.enabled) return;

		if (automation.isAutomodIgnoredMember(member, guild)) return;
		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		if (automation.isAutomodExempt(cfg, member.id, null, roleIds)) return;

		const minimum = automod.clampInt(filter.threshold, 7, 1, 3650);
		const createdAt = new Date(member.user.createdAt);
		const ageMs = Date.now() - createdAt.getTime();
		if (!automod.testAccountAge(member.user, { threshold: minimum })) return;

		const ageDays = Math.floor(ageMs / DAY_MS);
		const strikeInfo = await automation.recordAutomodStrike(
			client.db.prisma,
			cfg,
			guild.id,
			member.id,
		);
		const result = await automation.applyAutomodPunishments(
			client,
			guild,
			member,
			cfg,
			"accountage",
			{
				escalation: strikeInfo?.escalation,
				reason: `Automod: account age (${ageDays}d old, minimum ${minimum}d)`,
			},
		);

		await sendAutomodLog(
			guild,
			cfg,
			{
				author: { tag: member.user.tag, id: member.id },
				channelId: null,
				content:
					`Account created ${time(createdAt, TimestampStyles.RelativeTime)} ` +
					`(${ageDays} days old, minimum ${minimum}).`,
			},
			{ type: "accountage", filter },
			result,
			strikeInfo,
		);

		log.info(
			`Automod accountage in ${guild.name}: ${member.user.tag} ` +
				`(${ageDays}d old, minimum ${minimum}d) -> ` +
				`${result.actions.join(", ") || "no action"}`,
		);
	},
};
