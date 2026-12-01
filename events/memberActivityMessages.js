const { Events } = require("discord.js");
const { getLogger } = require("../lib/logger");
const prisma = require("../prisma/client");

const log = getLogger("member activity messages");
const { handleRoleAssignment } = require("../lib/roleRequirementEvaluator.js");
const { recordMessageForUser } = require("../lib/activity.js");
const inactivity = require("../lib/inactivity.js");
module.exports = {
	name: Events.MessageCreate,
	description: "updates member activity for every message",

	/**
	 * @param {Client} client
	 * @param {Message<true>} message
	 */
	async execute(client, message) {
		if (!message.guild || message.author.bot) return;

		// Channels on the inactivity ignore list do not count as activity, but
		// the message still counts toward the activity stats.
		const ignored = await inactivity
			.isIgnoredChannel(
				prisma,
				message.guild.id,
				message.channelId,
				message.channel?.parentId,
			)
			.catch(() => false);

		await prisma.guildMemberActivity.upsert({
			where: {
				guildId_userId: {
					guildId: message.guild.id,
					userId: message.author.id,
				},
			},
			create: {
				guildId: message.guild.id,
				userId: message.author.id,
				messageCount: 1,
				...(ignored ? {} : { lastMessageAt: new Date() }),
			},
			update: {
				messageCount: {
					increment: 1,
				},
				...(ignored ? {} : { lastMessageAt: new Date() }),
			},
		});
		await recordMessageForUser(
			prisma,
			message.guild.id,
			message.author.id,
			message.channelId,
			new Date(),
		).catch((err) =>
			log.warn(`Failed to record message activity: ${err.message}`),
		);
		await handleRoleAssignment(message.guild, message.author.id);
	},
};
	