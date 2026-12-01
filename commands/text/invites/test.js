const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tracker = require("../../../lib/inviteTracker");
const { getGuildTheme } = require("../../../lib/themes");
const {
	parseTargetId,
	buildJoinTestReport,
} = require("../../../lib/joinTest");

module.exports = {
	commandId: "cee7bf04-cabf-4cc6-95e3-070b1d9b5e7c",
	name: "test",
	parent: "invites",
	description: "Preview welcome and auto-role results without a real join",
	usage: "invites test [@user]",
	aliases: ["preview", "simulate"],
	dmUse: false,
	guildUse: true,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;

		let targetId = message.author.id;
		if (args[0]) {
			targetId = parseTargetId(args[0]);
			if (!targetId) {
				return message.reply(
					buildMessage(
						"Mention a member or provide a user ID. Example: `invites test @user`.",
					),
				);
			}
		}

		const member = await guild.members
			.fetch(targetId)
			.catch(() => null);
		if (!member) {
			return message.reply(
				buildMessage("I couldn't find that member in this server."),
			);
		}

		const [config, activity, requirements, theme] = await Promise.all([
			prisma.guildInviteConfig
				.findUnique({ where: { guildId: guild.id } })
				.catch(() => null),
			prisma.guildMemberActivity
				.findUnique({
					where: {
						guildId_userId: {
							guildId: guild.id,
							userId: targetId,
						},
					},
				})
				.catch(() => null),
			prisma.guildMemberRoleRequirement
				.findMany({
					where: { guildId: guild.id },
					orderBy: { createdAt: "asc" },
				})
				.catch(() => []),
			getGuildTheme(prisma, guild.id).catch(() => null),
		]);

		const roles = await guild.roles
			.fetch()
			.catch(() => guild.roles.cache);

		const inviterId =
			targetId === message.author.id ? null : message.author.id;
		let invites = 0;
		if (inviterId) {
			const stats = await tracker
				.getStats(prisma, guild.id, inviterId, message.member)
				.catch(() => null);
			invites = stats?.total ?? 0;
		}

		const text = buildJoinTestReport({
			config,
			member,
			inviterId,
			invites,
			requirements,
			activity,
			roles,
			me: guild.members.me,
			canManageRoles:
				guild.members.me?.permissions.has(
					PermissionsBitField.Flags.ManageRoles,
				) ?? false,
			theme,
		});

		return message.reply(buildMessage(text, 0x5865f2));
	},
};
