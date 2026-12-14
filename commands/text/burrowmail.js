const { CATEGORY, PERMS, say, needGuild } = require("../../lib/fun/present");
const { parseMailArgs, composeLetter, markRead } = require("../../lib/fun/social");

module.exports = {
	commandId: "83212744-d35f-4e27-b51f-180eaa6cbe3e",
	name: "burrowmail",
	aliases: ["lovemail"],
	slash: false,
	description: "Send a love letter or christmas card, then read your mailbox.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}burrowmail love @user your words",
	examples: ["{prefix}burrowmail christmas @friend warm wishes", "{prefix}burrowmail box", "{prefix}burrowmail read <id>"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(say(guildError));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(say("The burrow ledger is asleep."));
		const mentioned = message.mentions?.users?.first?.();
		const parsed = parseMailArgs(args, mentioned?.id || null);
		if (parsed.action === "help") {
			return message.reply(say("🐰 **Mailbox**\n`c.burrowmail love @user words`\n`c.burrowmail christmas @user words`\n`c.burrowmail box`\n`c.burrowmail read <id>`"));
		}
		if (parsed.action === "box") {
			const rows = await prisma.funLetter.findMany({
				where: { guildId: message.guildId, toId: message.author.id },
				orderBy: { createdAt: "desc" },
				take: 8,
			});
			if (!rows.length) return message.reply(say("Your mailbox is empty. A quiet burrow is still a burrow."));
			const lines = rows.map((row) => {
				const flag = row.readAt ? "read" : "new";
				return `\`${row.id}\` · ${row.kind} · ${flag} · ${row.body.slice(0, 60)}`;
			});
			return message.reply(say(`🐰 **Your mailbox**\n${lines.join("\n")}`));
		}
		if (parsed.action === "read") {
			if (!parsed.id) return message.reply(say("Give the letter id from `c.burrowmail box`."));
			const letter = await prisma.funLetter.findFirst({
				where: { id: parsed.id, guildId: message.guildId },
			});
			const result = markRead(letter, message.author.id);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			if (!letter.readAt) {
				await prisma.funLetter.update({ where: { id: letter.id }, data: { readAt: result.letter.readAt } });
			}
			return message.reply(say(`✉️ **${letter.kind} letter**\n${result.message}`));
		}
		if (mentioned?.bot) return message.reply(say("Bots don't keep a mailbox here."));
		const result = composeLetter({
			fromId: message.author.id,
			toId: parsed.toId,
			kind: parsed.kind,
			body: parsed.body,
		});
		if (result.error) return message.reply(say(`🥕 ${result.message}`));
		await prisma.funLetter.create({
			data: { guildId: message.guildId, ...result.letter },
		});
		return message.reply(say(result.message));
	},
};
