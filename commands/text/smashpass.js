const { PermissionsBitField, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { buildMessage, buildPanel } = require("../../lib/v2Reply");
const { smashPass } = require("../../lib/fun/text");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];

function needGuild(message) {
	if (!message.guildId) return "This command only works in a server, not in DMs.";
	return null;
}

module.exports = {
	commandId: "afe1d386-0bc0-408f-a8c2-229f25be59eb",
	name: "smashpass",
	aliases: ["sorp"],
	slash: false,
	description: "A smash-or-pass vote. c.smash is still the action gif.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}smashpass [@user]",
	examples: ["{prefix}smashpass @friend"],
	requiredBotPermissions: PERMS,
	async execute(message) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(buildMessage(guildError, ACCENT));
		const target = message.mentions?.users?.first?.() || message.author;
		if (target.bot) return message.reply(buildMessage("Bots don't get a smash-or-pass vote.", ACCENT));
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
		return message.reply(buildPanel(`**Smash or pass** — **${target.username}**\n${roll.line}\nVotes so far: smash **${tally.smash}** · pass **${tally.pass}**.`, [row], { color: ACCENT }));
	},
};
