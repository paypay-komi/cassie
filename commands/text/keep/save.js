const db = require("../../../db");
const { buildMessage } = require("../../../lib/v2Reply");
const { parseMessageRef, excerpt, cleanNote } = require("../../../lib/keepsake");
const { getLogger } = require("../../../lib/logger");

const log = getLogger("Keepsake");
const CAP = 50;

module.exports = {
	commandId: "b2d1f5e3-7c80-4d42-8f21-3a9b7e6d5c42",
	name: "save",
	parent: "keep",
	description: "Save the message you reply to, or a message link.",
	usage: "keep (reply) [note]",
	slash: false,

	async execute(message, args) {
		const ref = message.reference?.messageId
			? {
					guildId: message.guildId,
					channelId: message.reference.channelId || message.channelId,
					messageId: message.reference.messageId,
				}
			: parseMessageRef(args[0]);
		if (!ref || ref.guildId !== message.guildId) {
			return message.reply(buildMessage(
				"Reply to a message, or paste a link from this server.\nUsage: `c.keep` while replying, or `c.keep <message link> [note]`.",
			));
		}

		const channel = message.guild.channels.cache.get(ref.channelId);
		// Never copy text out of a channel the member cannot read.
		if (channel && !channel.permissionsFor(message.member)?.has(["ViewChannel", "ReadMessageHistory"])) {
			return message.reply(buildMessage("You can't read messages in that channel."));
		}
		const source = await channel?.messages?.fetch(ref.messageId).catch((err) => {
			log.warn(`Could not fetch message ${ref.messageId}: ${err.message}`);
			return null;
		});
		if (!source) {
			return message.reply(buildMessage("I couldn't find that message. It may have been deleted."));
		}

		const noteArgs = message.reference?.messageId ? args : args.slice(1);
		const note = cleanNote(noteArgs.join(" "));
		const count = await db.prisma.keepsake.count({
			where: { guildId: message.guildId, userId: message.author.id },
		});
		const existing = await db.prisma.keepsake.findUnique({
			where: {
				userId_guildId_messageId: {
					userId: message.author.id,
					guildId: message.guildId,
					messageId: ref.messageId,
				},
			},
		});
		if (!existing && count >= CAP) {
			return message.reply(buildMessage(`You already have ${CAP} keepsakes here. Forget one with \`c.keep forget <number>\`.`));
		}

		await db.prisma.keepsake.upsert({
			where: {
				userId_guildId_messageId: {
					userId: message.author.id,
					guildId: message.guildId,
					messageId: ref.messageId,
				},
			},
			create: {
				userId: message.author.id,
				guildId: message.guildId,
				channelId: ref.channelId,
				messageId: ref.messageId,
				excerpt: excerpt(source.content),
				note,
			},
			update: {
				excerpt: excerpt(source.content),
				note,
			},
		});
		return message.reply(buildMessage(
			existing ? "Updated that keepsake." : "Saved. `c.keep list` shows what you've kept.",
			0x57f287,
		));
	},
};
