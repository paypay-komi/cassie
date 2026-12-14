const { PermissionsBitField, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { buildMessage, buildPanel } = require("../../lib/v2Reply");
const { offerRing, breakRing, partneredWith } = require("../../lib/fun/social");
// Life-partner ring. c.marry already handles multi-spouse marriage; this is the single shared ring.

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
	commandId: "50529675-b997-4bac-b07c-ad4a12b21c6b",
	name: "wedring",
	aliases: ["lifepartner"],
	slash: false,
	description: "Offer one wedding ring and team up. Marriages stay on c.marry.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}wedring @user",
	examples: ["{prefix}wedring @friend", "{prefix}wedring status", "{prefix}wedring break"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(buildMessage(guildError, ACCENT));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(buildMessage("Database is unavailable.", ACCENT));
		const guildId = message.guildId;
		const head = String(args[0] || "").toLowerCase();
		const mine = await prisma.funLifePartner.findMany({
			where: {
				guildId,
				OR: [{ userA: message.author.id }, { userB: message.author.id }],
			},
		});

		if (head === "break") {
			const bond = partneredWith(mine, message.author.id);
			const result = breakRing(bond, message.author.id);
			if (result.error) return message.reply(buildMessage(result.message, ACCENT));
			await prisma.funLifePartner.update({ where: { id: bond.id }, data: { status: "broken" } });
			return message.reply(buildMessage(result.message, ACCENT));
		}

		const target = message.mentions?.users?.first?.();
		if (!target || head === "status" || !head) {
			const bond = partneredWith(mine, message.author.id);
			if (!bond) {
				return message.reply(buildMessage("No life-partner ring yet. Offer one with `c.wedring @friend`. `c.marry` is a separate marriage list.", ACCENT));
			}
			return message.reply(buildMessage(`💍 You share a **${bond.ring}** with your life partner.\nLove-tree water and group adventures get a partner bonus.\n\`c.wedring break\` sets the ring down.`, ACCENT));
		}
		if (target.bot) return message.reply(buildMessage("Bots don't wear rings.", ACCENT));
		const theirs = await prisma.funLifePartner.findMany({
			where: { guildId, OR: [{ userA: target.id }, { userB: target.id }] },
		});
		const result = offerRing({ fromId: message.author.id, toId: target.id, existing: [...mine, ...theirs] });
		if (result.error) return message.reply(buildMessage(result.message, ACCENT));
		const created = await prisma.funLifePartner.create({
			data: { guildId, ...result.record },
		});
		const row = new ActionRowBuilder().addComponents(
			new ButtonBuilder().setCustomId(`fun:ring:yes:${created.id}`).setLabel("Share the ring").setStyle(ButtonStyle.Success),
			new ButtonBuilder().setCustomId(`fun:ring:no:${created.id}`).setLabel("Decline").setStyle(ButtonStyle.Secondary),
		);
		return message.reply(buildPanel(`💍 **${message.author.username}** offers <@${target.id}> a ring.\nOne life partner. This is separate from \`c.marry\`.`, [row], { color: ACCENT, users: [target.id] }));
	},
};
