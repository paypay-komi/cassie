const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

function displayReason(reason) {
	const value = String(reason || "").replace(/\s+/g, " ").trim();
	if (!value) return "no reason";
	return value.length > 200 ? `${value.slice(0, 199)}…` : value;
}

module.exports = {
	commandId: "11f5a84f-03cb-4c50-b90f-effb9d3580fa",
	name: "set",
	description: "sets your afk optional message arg",
	args: ArgsBuilder.create().string("message", { description: "AFK message" }),
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],
	parent: "afk",

	async execute(message, args) {
		const reason = args.join(" ").trim();
		const dbReason = reason || "this user is afk";

		const afkData = await db.prisma.globalAfkUser.upsert({
			create: {
				userId: message.author.id,
				reason: dbReason,
			},
			update: {
				reason: dbReason,
			},
			where: {
				userId: message.author.id,
			},
		});
		message.client.afk.set(message.author.id, afkData);

		return message.reply({
			content: `👋 ${message.author}: You're now away — ${displayReason(reason)}`,
			allowedMentions: { parse: [] },
		});
	},
};
