const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { createAfkSummary } = require("../../../lib/afkSummary");

module.exports = {
	commandId: "e0712c98-e91c-4b4c-a873-1bf5e3cff84e",
	name: "remove",
	description: "removes your current afk if you have one",
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],
	parent: "afk",

	async execute(message) {
		const client = message.client;
		const userId = message.author.id;
		if (!client.afk.has(userId)) {
			return message.reply("You're not away right now.");
		}

		const afkData = client.afk.get(userId);
		const since = afkData?.since ? new Date(afkData.since) : new Date();

		const mentions = await db.prisma.globalAfkMention
			.findMany({
				where: { userId },
				orderBy: { createdAt: "desc" },
				take: 20,
			})
			.catch(() => []);

		await db.prisma.globalAfkUser
			.delete({ where: { userId } })
			.catch(() => {});
		client.afk.delete(userId);

		const { content, components, allowedMentions } = createAfkSummary({
			user: message.author,
			afkData,
			mentions,
			since,
		});

		return message.reply({ content, components, allowedMentions });
	},
};
