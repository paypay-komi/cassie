const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { parseMailArgs, composeLetter, markRead } = require("../../lib/fun/social");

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
	commandId: "83212744-d35f-4e27-b51f-180eaa6cbe3e",
	name: "lovemail",
	aliases: ["lovemail"],
	slash: false,
	description: "Send a love letter or christmas card, then read your mailbox.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}lovemail love @user your words",
	examples: ["{prefix}lovemail christmas @friend warm wishes", "{prefix}lovemail box", "{prefix}lovemail read <id>"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(buildMessage(guildError, ACCENT));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(buildMessage("Database is unavailable.", ACCENT));
		const mentioned = message.mentions?.users?.first?.();
		const parsed = parseMailArgs(args, mentioned?.id || null);
		if (parsed.action === "help") {
			return message.reply(buildMessage("**Mailbox**\n`c.lovemail love @user words`\n`c.lovemail christmas @user words`\n`c.lovemail box`\n`c.lovemail read <id>`", ACCENT));
		}
		if (parsed.action === "box") {
			const rows = await prisma.funLetter.findMany({
				where: { guildId: message.guildId, toId: message.author.id },
				orderBy: { createdAt: "desc" },
				take: 8,
			});
			if (!rows.length) return message.reply(buildMessage("Your mailbox is empty. Nothing here yet.", ACCENT));
			const lines = rows.map((row) => {
				const flag = row.readAt ? "read" : "new";
				return `\`${row.id}\` · ${row.kind} · ${flag} · ${row.body.slice(0, 60)}`;
			});
			return message.reply(buildMessage(`**Your mailbox**\n${lines.join("\n")}`, ACCENT));
		}
		if (parsed.action === "read") {
			if (!parsed.id) return message.reply(buildMessage("Give the letter id from `c.lovemail box`.", ACCENT));
			const letter = await prisma.funLetter.findFirst({
				where: { id: parsed.id, guildId: message.guildId },
			});
			const result = markRead(letter, message.author.id);
			if (result.error) return message.reply(buildMessage(result.message, ACCENT));
			if (!letter.readAt) {
				await prisma.funLetter.update({ where: { id: letter.id }, data: { readAt: result.letter.readAt } });
			}
			return message.reply(buildMessage(`✉️ **${letter.kind} letter**\n${result.message}`, ACCENT));
		}
		if (mentioned?.bot) return message.reply(buildMessage("Bots don't keep a mailbox here.", ACCENT));
		const result = composeLetter({
			fromId: message.author.id,
			toId: parsed.toId,
			kind: parsed.kind,
			body: parsed.body,
		});
		if (result.error) return message.reply(buildMessage(result.message, ACCENT));
		await prisma.funLetter.create({
			data: { guildId: message.guildId, ...result.letter },
		});
		return message.reply(buildMessage(result.message, ACCENT));
	},
};
