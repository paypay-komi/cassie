const { userMention, channelMention, roleMention } = require("discord.js");
const { ArgsBuilder } = require("../../../lib/argsBuilder");
const { parseTagName } = require("../../../lib/tagArgs");

module.exports = {
	commandId: "2c6dfa53-2bde-4503-b6c1-12f8b016c70b",
	name: "info",
	parent: "tag",
	description: "Show metadata about a tag.",
	args: ArgsBuilder.create()
		.string("name", { required: true, description: "Tag name" }),
	dmUse: false,

	async execute(message, args) {
		const db = require("../../../db");

		if (!args.length) {
			return message.reply("Usage: `c.tag info <name>`");
		}

		const name = parseTagName(args);

		const tag = await db.prisma.guildTag.findUnique({
			where: {
				guildId_name: { guildId: message.guildId, name },
			},
		});

		if (!tag) {
			return message.reply(`No tag named \`${name}\` exists in this server.`);
		}

		const created = `<t:${Math.floor(tag.createdAt.getTime() / 1000)}:R>`;
		const updated = `<t:${Math.floor(tag.updatedAt.getTime() / 1000)}:R>`;

		message.reply(
			[
				`📋 **Tag:** \`${tag.name}\``,
				`**Uses:** ${tag.uses}`,
				`**Created by:** ${userMention(tag.creatorId)} ${created}`,
				`**Last updated:** ${updated}`,
			].join("\n"),
		);
	},
};
