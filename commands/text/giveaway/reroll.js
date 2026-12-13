const { PermissionsBitField } = require("discord.js");
const { pickWinners } = require("../../../lib/giveaways");
const flow = require("../../../lib/giveawayFlow");
const { say, ERR, OK } = require("../../../lib/v2Panel");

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
		if (!row) return message.reply(say("Give the giveaway id or its message id.", ERR));
		if (!row.ended || row.cancelled) return message.reply(say("Reroll an ended giveaway.", ERR));
		const previous = new Set((row.winnerIds || "").split(",").filter(Boolean));
		const pool = row.entries.map((entry) => entry.userId).filter((id) => !previous.has(id));
		const winners = pickWinners(pool, row.winnerCount);
		if (!winners.length) return message.reply(say("Nobody eligible is left to win.", ERR));
		await prisma.giveaway.update({
			where: { id: row.id },
			data: { winnerIds: winners.join(",") },
		});
		await flow.refreshMessage(message.client, { ...row, winnerIds: winners.join(",") }, row.entries.length);
		await message.channel.send({
			content: `🎉 Rerolled: ${winners.map((id) => `<@${id}>`).join(", ")} won **${row.prize}**.`,
			allowedMentions: { users: winners, parse: [] },
		});
		return message.reply(say("Rerolled.", OK));
	},
};
