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
	fail,
	parseId,
	resolveMember,
	memberStateLine,
	memberDetails,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "7fa4a255-c8b8-46d0-a7d1-fd072b4ae58e",
	name: "member",
	description: "View boost state for a member",
	aliases: ["members", "booster"],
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
						"## Tracked Boosters\nNo members are tracked yet.",
						0xf47fff,
					);
				}
				return reply(
					message,
					`## Tracked Boosters\n${tracked.map((state) => memberStateLine(state)).join("\n")}`,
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
						`## Member Sync Complete\nProcessed **${result.processed}** members.${result.errors?.length ? `\n\nErrors: ${result.errors.slice(0, 5).join("; ")}` : ""}`,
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
					`## Member Synced\n${member} is now **${result.state?.streak ?? 0}** days into their boost streak.`,
				);
			}

			const member = await resolveMember(guild, userArg);
			if (!member) {
				return fail(
					message,
					"## Member Not Found\nMention a server member, or use `c.boost member list`.",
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
