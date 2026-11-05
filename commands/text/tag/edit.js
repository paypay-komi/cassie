const { PermissionsBitField } = require("discord.js");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { splitNameAndContent } = require("../../../lib/tagArgs");

module.exports = {

commandId: "72955a75-0960-4591-a994-d94adfcc6da1",
	name: "edit",
	parent: "tag",
	description: "Edit a tag's content. Only the creator or members with Manage Messages can edit tags.",
	args: ArgsBuilder.create()
		.string("name", { required: true, description: "Tag name" })
		.string("content", { required: true, description: "New tag content" }),
	guildOwnerOnly: true,
	dmUse: false,

	async execute(message, args) {
		const db = require("../../../db");
		const { name, content } = splitNameAndContent(args);

		if (!name || !content) {
			return message.reply(
				"Usage: `c.tag edit <name> <new content>` — use quotes or `|` for multi-word names: `c.tag edit \"rules of life\" Be nice`.",
			);
		}

		if (content.length > 2000) {
			return message.reply("Tag content must be 2000 characters or less.");
		}

		const tag = await db.prisma.guildTag.findUnique({
			where: {
				guildId_name: { guildId: message.guildId, name },
			},
		});

		if (!tag) {
			return message.reply(`No tag named \`${name}\` exists in this server.`);
		}

		const canManage = message.member?.permissions?.has(
			PermissionsBitField.Flags.ManageMessages,
		);

		if (tag.creatorId !== message.author.id && !canManage) {
			return message.reply(
				"You can only edit your own tags unless you have the Manage Messages permission.",
			);
		}

		await db.prisma.guildTag.update({
			where: { id: tag.id },
			data: { content },
		});

		message.reply(`✅ Tag \`${name}\` updated.`);
	},
};
