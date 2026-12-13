const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { parseGiveawayStart } = require("../../../lib/giveaways");
const flow = require("../../../lib/giveawayFlow");
const { say, ERR } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "c68bc69a-3e53-4827-b79e-65d5e058ad99",
	name: "start",
	parent: "giveaway",
	description: "Start a giveaway in this channel.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const parsed = parseGiveawayStart(args);
		if (parsed.error === "time") {
			return message.reply(say("Give a length between 15 seconds and 30 days, like `1h`.", ERR));
		}
		if (parsed.error === "winners") return message.reply(say("Winner count has to be from 1 to 20.", ERR));
		if (parsed.error === "role") return message.reply(say("`--role` needs a role mention.", ERR));
		if (parsed.error) {
			return message.reply(say("Usage: `giveaway start <time> <winners> <prize> [--role @role]`", ERR));
		}
		const open = await db.prisma.giveaway.count({
			where: { guildId: message.guildId, ended: false },
		});
		if (open >= 10) return message.reply(say("This server already has 10 open giveaways.", ERR));

		const row = await db.prisma.giveaway.create({
			data: {
				guildId: message.guildId,
				channelId: message.channelId,
				hostId: message.author.id,
				prize: parsed.prize,
				winnerCount: parsed.winners,
				endsAt: new Date(Date.now() + parsed.duration),
				requiredRoleId: parsed.roleId,
			},
		});
		const sent = await message.channel.send(flow.payloadFor(row, 0));
		await db.prisma.giveaway.update({
			where: { id: row.id },
			data: { messageId: sent.id },
		});
		return message.react("✅").catch(() => {});
	},
};
