const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { CATEGORY, PERMS, panel, say, needGuild } = require("../../lib/fun/present");
const { offerRing, breakRing, partneredWith } = require("../../lib/fun/social");

// Life-partner ring. c.marry already handles multi-spouse marriage; this is the single shared ring.
module.exports = {
	commandId: "50529675-b997-4bac-b07c-ad4a12b21c6b",
	name: "wedring",
	aliases: ["lifepartner"],
	slash: false,
	description: "Offer one carrot wedding ring and team up. Marriages stay on c.marry.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}wedring @user",
	examples: ["{prefix}wedring @friend", "{prefix}wedring status", "{prefix}wedring break"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(say(guildError));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(say("The burrow ledger is asleep."));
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
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funLifePartner.update({ where: { id: bond.id }, data: { status: "broken" } });
			return message.reply(say(result.message));
		}

		const target = message.mentions?.users?.first?.();
		if (!target || head === "status" || !head) {
			const bond = partneredWith(mine, message.author.id);
			if (!bond) {
				return message.reply(say("🐰 No life-partner ring yet. Offer one with `c.wedring @friend`. `c.marry` is a separate marriage list."));
			}
			return message.reply(say(`💍 You share a **${bond.ring}** with your life partner.\nLove-tree water and group adventures get a partner bonus.\n\`c.wedring break\` sets the ring down.`));
		}
		if (target.bot) return message.reply(say("Bots don't wear carrot rings."));
		const theirs = await prisma.funLifePartner.findMany({
			where: { guildId, OR: [{ userA: target.id }, { userB: target.id }] },
		});
		const result = offerRing({ fromId: message.author.id, toId: target.id, existing: [...mine, ...theirs] });
		if (result.error) return message.reply(say(`🥕 ${result.message}`));
		const created = await prisma.funLifePartner.create({
			data: { guildId, ...result.record },
		});
		const row = new ActionRowBuilder().addComponents(
			new ButtonBuilder().setCustomId(`fun:ring:yes:${created.id}`).setLabel("Share the ring").setStyle(ButtonStyle.Success),
			new ButtonBuilder().setCustomId(`fun:ring:no:${created.id}`).setLabel("Hop away").setStyle(ButtonStyle.Secondary),
		);
		return message.reply(panel(
			`💍 **${message.author.username}** offers <@${target.id}> a carrot ring.\nOne life partner. This is separate from \`c.marry\`.`,
			[row],
			[target.id],
		));
	},
};
