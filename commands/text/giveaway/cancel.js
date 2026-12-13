const { PermissionsBitField } = require("discord.js");
const flow = require("../../../lib/giveawayFlow");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "2dbdb93c-dcd4-416b-9fb8-7055b6992ed9",
	name: "cancel",
	parent: "giveaway",
	description: "Cancel a giveaway without picking winners.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const row = await flow.findGiveaway(prisma, message.guildId, args[0]);
		if (!row) return message.reply(buildMessage("Give the giveaway id or its message id."));
		if (row.ended) return message.reply(buildMessage("That giveaway already ended."));
		await prisma.giveaway.update({
			where: { id: row.id },
			data: { cancelled: true, endsAt: new Date() },
		});
		await flow.settle(message.client, row.id);
		return message.reply(buildMessage("Giveaway cancelled."));
	},
};
