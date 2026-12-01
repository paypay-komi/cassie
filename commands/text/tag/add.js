const { PermissionsBitField } = require("discord.js");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { splitNameAndContent } = require("../../../lib/tagArgs");

module.exports = {
	commandId: "2986f8de-bd20-44d4-9b8d-51e0d6d4b71a",
	name: "add",
	parent: "tag",
	description: "Create a new tag. Requires Manage Server.",
	args: ArgsBuilder.create()
		.string("name", { required: true, description: "Tag name" })
		.string("content", { required: true, description: "Tag content" }),
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	dmUse: false,

	async execute(message, args) {
		const db = require("../../../db");
		const { name, content } = splitNameAndContent(args);

		if (!name || !content) {
			return message.reply(
				"Usage: `c.tag add <name> <content>` — use quotes or `|` for multi-word names: `c.tag add \"rules of life\" Be nice` or `c.tag add rules of life | Be nice`.",
			);
		}

		if (name.length > 100) {
			return message.reply("Tag name must be 100 characters or less.");
		}

		if (content.length > 1000) {
			return message.reply(
				"Tag content must be 1000 characters or less.",
			);
		}

		const existing = await db.prisma.guildTag.findUnique({
			where: {
				guildId_name: { guildId: message.guildId, name },
			},
		});

		if (existing) {
			return message.reply(
				`A tag named \`${name}\` already exists in this server. Use \`c.tag edit "${name}" <new content>\` to update it.`,
			);
		}

		await db.prisma.guildTag.create({
			data: {
				guildId: message.guildId,
				name,
				content,
				creatorId: message.author.id,
			},
		});

		return message.reply(`✅ Tag \`${name}\` created.`);
	},
};
