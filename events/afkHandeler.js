const {
	Events,
	userMention,
	channelMention,
	roleMention,
	time,
} = require("discord.js");
const db = require("../db");
const { afkChannelIgnored } = require("../lib/serverops/cache");

function safeCreateMention(afkUserId, message) {
	// fire-and-forget, don't block reply
	db.prisma.globalAfkMention
		.create({
			data: {
				userId: afkUserId,
				guildId: message.guildId || "DM",
				channelId: message.channelId,
				messageId: message.id,
				mentionedBy: message.author.id,
			},
		})
		.catch(() => {});
	db.prisma.globalAfkUser
		.update({
			where: { userId: afkUserId },
			data: { mentionCount: { increment: 1 } },
		})
		.catch(() => {});
}

module.exports = {
	name: Events.MessageCreate,
	async execute(client, message) {
		if (message.author.bot) return;
		if (message.guildId && afkChannelIgnored(message.guildId, message.channelId)) return;

		const mentions = message.mentions;
		if (mentions.users.size === 0) return;
		const now = Date.now();
		let final_message = "";
		const pingIds = [];
		for (const user of mentions.users.values()) {
			const afk_data = client.afk.get(user.id);
			if (!afk_data) continue;

			safeCreateMention(user.id, message);
			if (afk_data.SnoozeMentionsUntil > now) continue;

			const date = new Date(afk_data.since);
			final_message += `${userMention(afk_data.userId)} has been afk since: ${time(date)} (${time(date, "R")})\n reason: ${afk_data.reason}\n`;
			pingIds.push(afk_data.userId);
		}
		if (final_message == "") return;
		// Only ping the AFK member(s) — never @everyone/@here/roles from the reason.
		message
			.reply({ content: final_message, allowedMentions: { parse: [], users: pingIds } })
			.catch(() => {});
	},
};
