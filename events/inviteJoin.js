const { Events, userMention } = require("discord.js");
const { getLogger } = require("../lib/logger");
const tracker = require("../lib/inviteTracker");

const log = getLogger("InviteTracker");

module.exports = {
	name: Events.GuildMemberAdd,

	async execute(client, member) {
		if (!member?.guild || member.user.bot) return;

		const prisma = client.db.prisma;
		const guild = member.guild;

		const [inviteConfig, welcomeConfig] = await Promise.all([
			prisma.guildInviteConfig
				.findUnique({ where: { guildId: guild.id } })
				.catch(() => null),
			prisma.guildWelcomeConfig
				.findUnique({ where: { guildId: guild.id } })
				.catch(() => null),
		]);

		const tracking = inviteConfig?.trackingEnabled !== false;
		// Fall back to the old invite config until a guild saves its welcome
		// settings in the new dedicated tab.
		const welcome =
			welcomeConfig ||
			(inviteConfig
				? {
						enabled: true,
						channelId: inviteConfig.channelId,
						message: inviteConfig.message,
					}
				: null);
		const wantWelcome = Boolean(
			welcome && welcome.enabled !== false && welcome.channelId,
		);

		if (!tracking && !wantWelcome) return;

		const detected = await tracker.detect(client, guild);

		if (tracking) {
			const fakeDays = inviteConfig?.fakeAccountDays ?? 0;
			const ageMs = Date.now() - member.user.createdTimestamp;
			const fake =
				fakeDays > 0 && ageMs < fakeDays * 24 * 60 * 60 * 1000;

			let inviteRow = null;
			if (detected.code && detected.inviterId) {
				try {
					inviteRow = await prisma.invite.upsert({
						where: {
							guildId_code: {
								guildId: guild.id,
								code: detected.code,
							},
						},
						update: { uses: { increment: 1 } },
						create: {
							guildId: guild.id,
							code: detected.code,
							inviterId: detected.inviterId,
							uses: 1,
						},
					});
				} catch (err) {
					log.warn(`Failed to record invite use: ${err.message}`);
				}
			}

			try {
				await prisma.inviteJoin.create({
					data: {
						guildId: guild.id,
						userId: member.id,
						inviteId: inviteRow?.id ?? null,
						fake,
					},
				});
			} catch (err) {
				log.warn(`Failed to record join for ${member.id}: ${err.message}`);
			}
		}

		if (!wantWelcome) return;

		const channel = guild.channels.cache.get(welcome.channelId);
		if (!channel || !channel.isTextBased()) return;

		let invites = 0;
		if (detected.inviterId) {
			try {
				const inviterMember =
					guild.members.cache.get(detected.inviterId) || null;
				const stats = await tracker.getStats(
					prisma,
					guild.id,
					detected.inviterId,
					inviterMember,
				);
				invites = stats.total;
			} catch {
				/* ignore */
			}
		}

		const template = welcome.message || tracker.DEFAULT_MESSAGE;
		const content = tracker.renderMessage(template, {
			user: member.toString(),
			userTag: member.user.tag,
			inviter: detected.inviterId
				? `${userMention(detected.inviterId)}`
				: "Unknown",
			invites,
			guild: guild.name,
			code: detected.code ?? "unknown",
		});

		await channel
			.send({ content, allowedMentions: { users: [member.id] } })
			.catch((err) =>
				log.warn(`Failed to send welcome message: ${err.message}`),
			);
	},
};