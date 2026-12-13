const { PermissionsBitField } = require("discord.js");
const flow = require("../../../lib/giveawayFlow");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "44f57ac4-0d1b-4e20-a0a7-68ce691d8f01",
	name: "end",
	parent: "giveaway",
	description: "End a giveaway now and draw winners.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const row = await flow.findGiveaway(message.client.db.prisma, message.guildId, args[0]);
		if (!row) return message.reply(buildMessage("Give the giveaway id or its message id."));
		if (row.ended) return message.reply(buildMessage("That giveaway already ended."));
		await message.client.db.prisma.giveaway.update({
			where: { id: row.id },
			data: { endsAt: new Date() },
		});
		const settled = await flow.settle(message.client, row.id);
		if (!settled) return message.reply(buildMessage("I couldn't reach that giveaway's channel."));
		return message.reply(buildMessage("Giveaway ended."));
	},
};
