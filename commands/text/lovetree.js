const { CATEGORY, PERMS, say, needGuild } = require("../../lib/fun/present");
const { waterTree, treeStatus, partneredWith } = require("../../lib/fun/social");

module.exports = {
	commandId: "984ba53d-7f64-4a19-9acc-044475af11f7",
	name: "lovetree",
	aliases: ["carrottree"],
	slash: false,
	description: "Water a love tree once a day. Streaks and a ring partner unlock zones.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}lovetree water",
	examples: ["{prefix}lovetree", "{prefix}lovetree water"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(say(guildError));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(say("The burrow ledger is asleep."));
		const guildId = message.guildId;
		const userId = message.author.id;
		const [tree, bonds] = await Promise.all([
			prisma.funLoveTree.findUnique({ where: { guildId_userId: { guildId, userId } } }),
			prisma.funLifePartner.findMany({
				where: { guildId, OR: [{ userA: userId }, { userB: userId }] },
			}),
		]);
		const partnered = Boolean(partneredWith(bonds, userId));
		const head = String(args[0] || "").toLowerCase();
		if (head !== "water") return message.reply(say(treeStatus(tree, partnered)));
		const result = waterTree(tree, Date.now(), { partnered });
		if (result.error) return message.reply(say(`🥕 ${result.message}`));
		const data = {
			drops: result.tree.drops,
			streak: result.tree.streak,
			lastWatered: result.tree.lastWatered,
			zone: result.tree.zone,
		};
		await prisma.funLoveTree.upsert({
			where: { guildId_userId: { guildId, userId } },
			create: { guildId, userId, ...data },
			update: data,
		});
		return message.reply(say(result.message));
	},
};
