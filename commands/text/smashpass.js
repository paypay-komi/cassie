const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { CATEGORY, PERMS, panel, say, needGuild } = require("../../lib/fun/present");
const { smashPass } = require("../../lib/fun/text");

module.exports = {
	commandId: "afe1d386-0bc0-408f-a8c2-229f25be59eb",
	name: "smashpass",
	aliases: ["sorp"],
	slash: false,
	description: "A cute smash-or-pass hop. c.smash is still the action gif.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}smashpass [@user]",
	examples: ["{prefix}smashpass @friend"],
	requiredBotPermissions: PERMS,
	async execute(message) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(say(guildError));
		const target = message.mentions?.users?.first?.() || message.author;
		if (target.bot) return message.reply(say("Bots don't get a smash-or-pass vote."));
		const roll = smashPass(Math.random);
		const prisma = message.client?.db?.prisma;
		let tally = { smash: 0, pass: 0 };
		if (prisma) {
			tally = await prisma.funSmashTally.upsert({
				where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
				create: { guildId: message.guildId, userId: target.id },
				update: {},
			});
		}
		const row = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId(`fun:smash:s:${message.guildId}:${target.id}`)
				.setLabel("Smash")
				.setStyle(ButtonStyle.Success),
			new ButtonBuilder()
				.setCustomId(`fun:smash:p:${message.guildId}:${target.id}`)
				.setLabel("Pass")
				.setStyle(ButtonStyle.Secondary),
		);
		return message.reply(panel(
			`🐰 **Smash or pass** — **${target.username}**\n${roll.line}\nVotes so far: smash **${tally.smash}** · pass **${tally.pass}**.`,
			[row],
		));
	},
};
