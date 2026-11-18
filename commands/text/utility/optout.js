const { PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { ArgsBuilder } = require("../../../lib/argsBuilder");

module.exports = {

commandId: "b4e435d8-d26e-4afe-b73b-2dc0b46c8abb",
	name: "optout",
	description: "Manage optional DM notifications.",
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot information and configuration.",
		order: 10,
	},
	args: ArgsBuilder.create()
		.string("option", { description: "Option to toggle, e.g. \"dms\" or \"ideas\"" }),
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory],

	async execute(message, args) {
		const sub = args[0]?.toLowerCase();

		if (sub === "dms") {
			const existing = await db.prisma.userVoteStats.findUnique({
				where: { userId: message.author.id },
			});

			const currentlyOptedOut = existing?.voteDmOptOut ?? false;

			await db.prisma.userVoteStats.upsert({
				where: { userId: message.author.id },
				update: { voteDmOptOut: !currentlyOptedOut },
				create: {
					userId: message.author.id,
					voteDmOptOut: true,
				},
			});

			if (currentlyOptedOut) {
				return message.reply("✅ You'll now receive vote thank-you DMs again.");
			} else {
				return message.reply("✅ You've opted out of vote thank-you DMs. Run `c.optout dms` again to re-enable them.");
			}
		}

		if (sub === "ideas") {
			const enabled = await db.ideas.getIdeaDmEnabled(
				message.author.id,
			);
			await db.ideas.setIdeaDmEnabled(
				message.author.id,
				!enabled,
			);

			if (enabled) {
				return message.reply(
					"✅ You've opted out of idea update DMs. Run `c.optout ideas` again to re-enable them.",
				);
			}
			return message.reply(
				"✅ You'll now receive idea update DMs again.",
			);
		}

		return message.reply(
			"Available options:\n`c.optout dms` — toggle vote thank-you DMs\n`c.optout ideas` — toggle idea update DMs",
		);
	},
};
