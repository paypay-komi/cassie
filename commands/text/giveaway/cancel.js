const { PermissionsBitField } = require("discord.js");
const flow = require("../../../lib/giveawayFlow");
const { say, ERR, OK } = require("../../../lib/v2Panel");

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
		if (!row) return message.reply(say("Give the giveaway id or its message id.", ERR));
		if (row.ended) return message.reply(say("That giveaway already ended.", ERR));
		await prisma.giveaway.update({
			where: { id: row.id },
			data: { cancelled: true, endsAt: new Date() },
		});
		await flow.settle(message.client, row.id);
		return message.reply(say("Giveaway cancelled.", OK));
	},
};
