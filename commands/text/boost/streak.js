const { PermissionsBitField } = require("discord.js");
const {
	getTrackedMembers,
	getMemberDetails,
	syncMember,
	reconcileGuild,
} = require("../../../lib/boost/service");
const {
	reply,
	ok,
	warn,
	fail,
	parseId,
	resolveMember,
	memberStateLine,
	memberDetails,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "5150fa48-e4c4-44b8-ad44-370e3852727c",
	name: "streak",
	description: "View, sync, or reset boost streaks",
	aliases: ["streaks"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const action = String(args[0] || "list").toLowerCase();
			const userArg = args[1] || args[0];

			if (action === "list") {
				const tracked = await getTrackedMembers(prisma, guild.id, 15);
				if (!tracked.length) {
					return reply(
						message,
						"## Boost Streaks\nNo members are tracked yet.",
						0xf47fff,
					);
				}
				return reply(
					message,
					`## Boost Streaks\n${tracked.map((state) => memberStateLine(state)).join("\n")}`,
					0xf47fff,
				);
			}

			if (action === "sync") {
				if (parseId(userArg).toLowerCase() === "all") {
					const result = await reconcileGuild({
						client: message.client,
						guild,
						full: true,
					});
					return ok(
						message,
						`## Streak Sync Complete\nProcessed **${result.processed}** members.${result.errors?.length ? `\n\nErrors: ${result.errors.slice(0, 5).join("; ")}` : ""}`,
					);
				}
				const member = await resolveMember(guild, userArg);
				if (!member) {
					return fail(message, "## Member Not Found\nMention a server member.");
				}
				const result = await syncMember({
					client: message.client,
					guild,
					userId: member.id,
				});
				if (!result.ok) {
					return fail(message, `## Sync Failed\n${result.error || "Unknown error"}`);
				}
				return ok(
					message,
					`## Streak Synced\n${member} is now **${result.state?.streak ?? 0}** days into their boost streak.`,
				);
			}

			if (action === "reset") {
				const confirmed = String(args[2] || "").toLowerCase() === "confirm";
				const member = await resolveMember(guild, userArg);
				if (!member) {
					return fail(message, "## Member Not Found\nMention a server member.");
				}
				const existing = await prisma.memberBoostStreak.findUnique({
					where: {
						guildId_userId: {
							guildId: guild.id,
							userId: member.id,
						},
					},
				});
				if (!existing) {
					return fail(
						message,
						"## Not Tracked\nThis member has no boost streak state.",
					);
				}
				if (!confirmed) {
					return warn(
						message,
						`## Confirm Reset\nThis will clear **${member.displayName}**'s current and longest streak. Run \`c.boost streak reset ${member} confirm\` to continue.\n\n-# Existing role grants are not changed.`,
					);
				}
				await prisma.memberBoostStreak.update({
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
						lastEventAt: new Date(),
						lastEventType: "manual_reset",
						lastReconciledAt: new Date(),
						lastError: null,
						needsReconcile: false,
					},
				});
				if (member.premiumSince) {
					await syncMember({
						client: message.client,
						guild,
						userId: member.id,
					});
				}
				return ok(
					message,
					`## Streak Reset\n**${member.displayName}**'s streak was reset.${member.premiumSince ? " Their active boost was re-detected." : ""}`,
				);
			}

			if (action === "show" || action === "view") {
				const member = await resolveMember(guild, userArg);
				if (!member) {
					return fail(message, "## Member Not Found\nMention a server member.");
				}
				const details = await getMemberDetails(
					prisma,
					guild.id,
					member.id,
				);
				return reply(
					message,
					memberDetails({ ...details, guild, member }),
					0xf47fff,
				);
			}

			const member = await resolveMember(guild, userArg);
			if (!member) {
				return fail(
					message,
					"## Unknown Action\nUse `list`, `show`, `sync`, or `reset`.",
				);
			}
			const details = await getMemberDetails(prisma, guild.id, member.id);
			return reply(
				message,
				memberDetails({ ...details, guild, member }),
				0xf47fff,
			);
		} catch (err) {
			return handleError(message, err);
		}
	},
};
