const { PermissionsBitField } = require("discord.js");
const { pickWinners } = require("../../../lib/giveaways");
const flow = require("../../../lib/giveawayFlow");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "5d2f8fd9-dc82-475a-8f82-db230cb07d98",
	name: "reroll",
	parent: "giveaway",
	description: "Draw new winners, skipping people who already won.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const row = await flow.findGiveaway(prisma, message.guildId, args[0]);
		if (!row) return message.reply(buildMessage("Give the giveaway id or its message id."));
		if (!row.ended || row.cancelled) return message.reply(buildMessage("Reroll an ended giveaway."));
		const previous = new Set((row.winnerIds || "").split(",").filter(Boolean));
		const pool = row.entries.map((entry) => entry.userId).filter((id) => !previous.has(id));
		const winners = pickWinners(pool, row.winnerCount);
		if (!winners.length) return message.reply(buildMessage("Nobody eligible is left to win."));
		await prisma.giveaway.update({
			where: { id: row.id },
			data: { winnerIds: winners.join(",") },
		});
		await flow.refreshMessage(message.client, { ...row, winnerIds: winners.join(",") }, row.entries.length);
		await message.channel.send({
			content: `🎉 Rerolled: ${winners.map((id) => `<@${id}>`).join(", ")} won **${row.prize}**.`,
			allowedMentions: { users: winners, parse: [] },
		});
		return message.reply(buildMessage("Rerolled."));
	},
};
